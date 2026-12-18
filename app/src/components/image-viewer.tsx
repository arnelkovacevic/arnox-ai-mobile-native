// Pregled slike na cijelom ekranu (kao na screenshotu 36): X, tri tačkice (opcije, donji prozor sa "Dodaj u favorite"),
// preuzimanje u galeriju, rotacija, ridimenzioniranje i ponovno slanje izmijenjene slike.
// Ne koristi RN Modal (zaključava ekran), nego overlay na nivou ekrana.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { ActivityIndicator, Image, PanResponder, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { captureRef } from 'react-native-view-shot';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as ImageManipulator from 'expo-image-manipulator';
import * as MediaLibrary from 'expo-media-library/legacy';
import { useI18n } from '@/i18n';
import { useToast } from '@/components/overlays';
import { getServerUrl } from '@/storage/settings';
import { loadToken } from '@/storage/token';
import { ensureLocalImage } from '@/attachments/image-files';
import { useSQLiteContext } from '@/db';
import { getAttachmentInfo, setAttachmentFavorite } from '@/db/favorites';
import { ActionMenu } from '@/components/action-menu';
import { IMAGE_COMPRESS } from '@/attachments/prepare-image';

// Koraci ridimenzioniranja (širina u px), redom.
const RESIZE_STEPS = [768, 512];

// Prilog sa servera (ID) ili slika koja postoji samo na telefonu.
export type ViewerTarget = number | { uri: string; name: string };

interface Viewer {
  open: (target: ViewerTarget) => void;
}

const ViewerContext = createContext<Viewer | null>(null);

export function useImageViewer(): Viewer {
  const v = useContext(ViewerContext);
  if (!v) throw new Error('useImageViewer mora biti unutar ImageViewerProvider');
  return v;
}

// noFavorite: slike koje nisu dio razgovora (ekran Slike) nemaju zapis za favorite.
export function ImageViewerProvider({ children, onResend, noFavorite = false }: { children: ReactNode; onResend: (base64: string) => Promise<void>; noFavorite?: boolean }) {
  const [target, setTarget] = useState<ViewerTarget | null>(null);
  const open = useCallback((next: ViewerTarget) => setTarget(next), []);
  const value = useMemo(() => ({ open }), [open]);
  return (
    <ViewerContext.Provider value={value}>
      {children}
      {target !== null ? (
        <ImageOverlay
          key={typeof target === 'number' ? target : target.uri}
          target={target}
          onClose={() => setTarget(null)}
          onResend={onResend}
          noFavorite={noFavorite}
        />
      ) : null}
    </ViewerContext.Provider>
  );
}

function pathOf(pts: { x: number; y: number }[]): string {
  return pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
}

function ImageOverlay({ target, onClose, onResend, noFavorite }: { target: ViewerTarget; onClose: () => void; onResend: (base64: string) => Promise<void>; noFavorite: boolean }) {
  const { t } = useI18n();
  const toast = useToast();
  const { top, bottom } = useSafeAreaInsets();
  const screen = useWindowDimensions();
  const db = useSQLiteContext();
  // -1: slika samo na telefonu (nema priloga, pa nema ni favorita).
  const serverId = typeof target === 'number' ? target : -1;
  const localUri = typeof target === 'number' ? null : target.uri;
  const [uri, setUri] = useState<string | null>(localUri);
  const [favorite, setFavorite] = useState(false);
  const [fileName, setFileName] = useState(typeof target === 'number' ? '' : target.name);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [edited, setEdited] = useState(false);
  const [resizeIndex, setResizeIndex] = useState(0);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  const [drawing, setDrawing] = useState(false);
  const [strokes, setStrokes] = useState<string[]>([]);
  // Trenutni potez: tačke u stanju (handler na otpuštanju čita posljednje stanje iz renderovanja).
  const [livePts, setLivePts] = useState<{ x: number; y: number }[]>([]);
  const boxRef = useRef<ComponentRef<typeof View>>(null);

  // Naziv i stanje omiljenog priloga iz lokalne baze.
  useEffect(() => {
    if (serverId < 0) return;
    let alive = true;
    getAttachmentInfo(db, serverId)
      .then((info) => {
        if (!alive || !info) return;
        setFavorite(info.favorite);
        setFileName(info.name);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [db, serverId]);

  // Dodavanje ili uklanjanje iz favorita; stanje se čuva lokalno.
  const toggleFavorite = async () => {
    const next = !favorite;
    setFavorite(next);
    setOptionsOpen(false);
    await setAttachmentFavorite(db, serverId, next).catch(() => {
      setFavorite(!next);
      toast.show(t('errorGeneric'));
    });
  };

  // Učitavanje slike (lokalna kopija ili preuzimanje) pri otvaranju.
  useEffect(() => {
    if (serverId < 0) return;
    void (async () => {
      const url = getServerUrl();
      const token = await loadToken().catch(() => null);
      if (!url || !token) return;
      try {
        setUri(await ensureLocalImage(url, token, serverId));
      } catch {
        toast.show(t('imgLoadFailed'), 'error');
      }
    })();
  }, [serverId, t, toast]);

  // Prirodne dimenzije slike (za pravilan omjer prikaza i snimanja).
  useEffect(() => {
    if (!uri) return;
    let alive = true;
    Image.getSize(uri, (w, h) => {
      if (alive) setNatural({ w, h });
    });
    return () => {
      alive = false;
    };
  }, [uri]);

  // Dimenzije kutije sa slikom: najveća moguća u prostoru, uz zadržan omjer.
  const area = { w: screen.width, h: Math.max(120, screen.height - top - bottom - 260) };
  const box = natural
    ? (() => {
        const scale = Math.min(area.w / natural.w, area.h / natural.h);
        return { w: Math.round(natural.w * scale), h: Math.round(natural.h * scale) };
      })()
    : { w: area.w, h: area.h };

  const transform = async (actions: ImageManipulator.Action[]) => {
    if (!uri || busy) return;
    setBusy(true);
    try {
      const res = await ImageManipulator.manipulateAsync(uri, actions, { compress: 0.9, format: ImageManipulator.SaveFormat.JPEG });
      setUri(res.uri);
      setNatural({ w: res.width, h: res.height });
      setEdited(true);
    } catch {
      toast.show(t('imgEditFailed'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const rotate = () => void transform([{ rotate: 90 }]);
  const resize = () => {
    if (resizeIndex >= RESIZE_STEPS.length) return;
    const width = RESIZE_STEPS[resizeIndex];
    setResizeIndex(resizeIndex + 1);
    void transform([{ resize: { width } }]);
  };

  // Crtanje: potez se hvata dodirom i prelazi u SVG putanju.
  // PanResponder se pravi pri svakom renderovanju, pa handleri uvijek vide aktuelni potez.
  const panResponder = PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderGrant: (e) => setLivePts([{ x: e.nativeEvent.locationX, y: e.nativeEvent.locationY }]),
    onPanResponderMove: (e) => setLivePts((pts) => [...pts, { x: e.nativeEvent.locationX, y: e.nativeEvent.locationY }]),
    onPanResponderRelease: () => {
      if (livePts.length > 1) setStrokes((st) => [...st, pathOf(livePts)]);
      setLivePts([]);
    },
    onPanResponderTerminate: () => setLivePts([]),
  });

  const undo = () => setStrokes((s) => s.slice(0, -1));
  const cancelDrawing = () => {
    setStrokes([]);
    setLivePts([]);
    setDrawing(false);
  };
  // Gotovo: snimi kutiju sa slikom i crtežima kao novu sliku pregleda.
  const finishDrawing = async () => {
    if (!boxRef.current || busy) return;
    if (strokes.length === 0) {
      setDrawing(false);
      return;
    }
    setBusy(true);
    try {
      const out = await captureRef(boxRef, { format: 'jpg', quality: 0.9, result: 'tmpfile' });
      setUri(out);
      setEdited(true);
      setStrokes([]);
      setDrawing(false);
    } catch {
      toast.show(t('imgAnnotateFailed'), 'error');
    } finally {
      setBusy(false);
    }
  };

  // Preuzimanje u galeriju (trenutna verzija, ako je izmijenjena, pa kopija iz keša).
  const download = async () => {
    if (!uri) return;
    const perm = await MediaLibrary.requestPermissionsAsync(true);
    if (!perm.granted) {
      toast.show(t('imgGalleryDenied'), 'error');
      return;
    }
    try {
      await MediaLibrary.saveToLibraryAsync(uri);
      toast.show(t('imgSaved'));
    } catch {
      toast.show(t('imgSaveFailed'), 'error');
    }
  };

  // Ponovno slanje izmijenjene slike kao novi prilog (original ostaje).
  const resend = async () => {
    if (!uri || busy) return;
    setBusy(true);
    try {
      const res = await ImageManipulator.manipulateAsync(uri, [], {
        compress: IMAGE_COMPRESS,
        format: ImageManipulator.SaveFormat.JPEG,
        base64: true,
      });
      if (!res.base64) throw new Error('no_base64');
      await onResend(res.base64);
      onClose();
    } catch {
      toast.show(t('imgEditFailed'), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.overlay} accessibilityViewIsModal>
      <View style={[styles.topBar, { paddingTop: top + 8 }]}>
        <Pressable onPress={onClose} style={styles.round} accessibilityLabel={t('imgClose')} accessibilityRole="button">
          <Ionicons name="close" size={22} color="#FFFFFF" />
        </Pressable>
        <View style={styles.topRight}>
          {noFavorite ? null : (
            <Pressable onPress={() => setOptionsOpen(true)} style={styles.round} accessibilityLabel={t('imgMore')} accessibilityRole="button">
              <Ionicons name="ellipsis-horizontal" size={22} color="#FFFFFF" />
            </Pressable>
          )}
          <Pressable onPress={() => void download()} style={styles.round} accessibilityLabel={t('imgDownload')} accessibilityRole="button">
            <Ionicons name="download-outline" size={22} color="#FFFFFF" />
          </Pressable>
        </View>
      </View>


      <View style={styles.stage}>
        <View ref={boxRef} collapsable={false} style={{ width: box.w, height: box.h }}>
          {uri ? (
            <Image source={{ uri }} style={styles.image} resizeMode="contain" onLoadEnd={() => setLoaded(true)} />
          ) : (
            <ActivityIndicator color="#FFFFFF" />
          )}
          {drawing ? (
            <View style={StyleSheet.absoluteFill} {...panResponder.panHandlers}>
              <Svg style={StyleSheet.absoluteFill} width={box.w} height={box.h}>
                {strokes.map((d, i) => (
                  <Path key={`s-${i}`} d={d} stroke="#FF3B30" strokeWidth={6} strokeLinecap="round" strokeLinejoin="round" fill="none" />
                ))}
                {livePts.length > 1 ? <Path d={pathOf(livePts)} stroke="#FF3B30" strokeWidth={6} strokeLinecap="round" strokeLinejoin="round" fill="none" /> : null}
              </Svg>
            </View>
          ) : null}
        </View>
        {busy || (uri && !loaded) ? <ActivityIndicator style={StyleSheet.absoluteFill} color="#FFFFFF" /> : null}
      </View>

      {drawing ? (
        <View style={[styles.bottomBar, { paddingBottom: bottom + 12 }]}>
          <Tool icon="close-outline" label={t('imgCancel')} onPress={cancelDrawing} disabled={busy} />
          <Tool icon="arrow-undo-outline" label={t('imgUndo')} onPress={undo} disabled={busy || strokes.length === 0} />
          <Tool icon="checkmark-outline" label={t('imgDone')} onPress={() => void finishDrawing()} disabled={busy || strokes.length === 0} />
        </View>
      ) : (
        <View style={[styles.bottomBar, { paddingBottom: bottom + 12 }]}>
          <Tool icon="refresh-outline" label={t('imgRotate')} onPress={rotate} disabled={busy || !uri} />
          <Tool icon="resize-outline" label={t('imgResize')} onPress={resize} disabled={busy || !uri || resizeIndex >= RESIZE_STEPS.length} />
          <Tool icon="brush-outline" label={t('imgAnnotate')} onPress={() => setDrawing(true)} disabled={busy || !uri} />
          <Tool icon="arrow-up-circle-outline" label={t('imgResend')} onPress={() => void resend()} disabled={busy || !uri || !edited} />
        </View>
      )}
      {optionsOpen ? (
        <ActionMenu
          header={fileName}
          top={top + 60}
          side="right"
          onClose={() => setOptionsOpen(false)}
          items={[
            ...(noFavorite
              ? []
              : [
                  {
                    key: 'favorite',
                    label: favorite ? t('imgFavRemove') : t('imgFavAdd'),
                    icon: favorite ? ('bookmark' as const) : ('bookmark-outline' as const),
                    onPress: () => void toggleFavorite(),
                  },
                ]),
          ]}
        />
      ) : null}
    </View>
  );
}

function Tool({ icon, label, onPress, disabled }: { icon: React.ComponentProps<typeof Ionicons>['name']; label: string; onPress: () => void; disabled: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} style={[styles.tool, disabled && styles.disabled]} accessibilityRole="button">
      <View style={styles.toolCircle}>
        <Ionicons name={icon} size={22} color="#FFFFFF" />
      </View>
      <Text style={styles.toolLabel}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: '#000000',
    zIndex: 100,
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
  },
  topRight: {
    flexDirection: 'row',
    gap: 10,
  },
  round: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.16)',
  },
  stage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  image: {
    width: '100%',
    height: '100%',
  },
  bottomBar: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingTop: 12,
  },
  tool: {
    alignItems: 'center',
    gap: 6,
    width: 96,
  },
  disabled: {
    opacity: 0.4,
  },
  toolCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.16)',
  },
  toolLabel: {
    color: '#FFFFFF',
    fontSize: 13,
    textAlign: 'center',
  },
});
