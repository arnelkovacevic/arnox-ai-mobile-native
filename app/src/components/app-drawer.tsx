// Bočni meni (sidebar) napravljen ručno, umjesto expo-router Drawer-a.
// Razlog: ekrani drawer-a su na iOS-u i Androidu native (react-native-screens) i ignorišu zaobljene
// uglove roditelja, pa glavni ekran ostaje oštar. Ovdje je glavni ekran običan View sa zaobljenim
// lijevim uglovima i overflow: hidden, pa su uglovi kao na slici 16.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { BackHandler, Keyboard, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  interpolateColor,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { usePathname } from 'expo-router';
import { hapticSwipe } from '@/platform/feedback';
import { DrawerContent } from '@/components/drawer-content';
import { Layout } from '@/constants/tokens';
import { useTheme } from '@/theme/theme';

// Radijus zaobljenja glavnog ekrana (izmjeren sa slike 16, oko 48 pt).
const RADIUS = 48;
const DURATION = 260;

interface DrawerApi {
  open: () => void;
  close: () => void;
  toggle: () => void;
  // Da li je meni otvoren (čita se u trenutku radnje, ne prati se u renderu).
  isOpen: () => boolean;
}

// Radnje menija su stabilne (ne mijenjaju se pri otvaranju), pa ekrani koji ih koriste
// (npr. chat) ne ponovo iscrtavaju kad se meni otvori ili zatvori.
const DrawerContext = createContext<DrawerApi | null>(null);
// Stanje otvorenosti, samo za komponente koje se moraju osvježiti kad se meni promijeni (sidebar).
const DrawerOpenContext = createContext<boolean>(false);

// Hook za ekrane koji otvaraju ili zatvaraju meni (npr. dugme hamburger).
export function useAppDrawer(): DrawerApi {
  const ctx = useContext(DrawerContext);
  if (!ctx) throw new Error('useAppDrawer mora biti unutar AppDrawer-a');
  return ctx;
}

// Da li je meni otvoren (za iscrtavanje). Koristi se samo tamo gdje je to zaista potrebno.
export function useAppDrawerOpen(): boolean {
  return useContext(DrawerOpenContext);
}

// Animira napredak menija (0 zatvoren, 1 otvoren). Kad animacija završi, javlja JS strani
// da li je meni otvoren, da bi se tek tada pojavio dodirni sloj za zatvaranje.
// Radi i na UI niti (gesta) i na JS niti (dugmad).
function settleProgress(progress: SharedValue<number>, setOpen: (value: boolean) => void, to: number) {
  'worklet';
  progress.value = withTiming(to, { duration: DURATION, easing: Easing.out(Easing.cubic) }, (finished) => {
    'worklet';
    if (finished) runOnJS(setOpen)(to === 1);
  });
}

// Gesta prevlačenja. Vrijednosti se mijenjaju u pomoćnim funkcijama (ne direktno u hook-u),
// pa je kod čitljiv i za pravila Reacta.
function buildPan(
  progress: SharedValue<number>,
  startProgress: SharedValue<number>,
  panelWidth: number,
  setOpen: (value: boolean) => void,
) {
  return Gesture.Pan()
    .activeOffsetX([-12, 12])
    .failOffsetY([-14, 14])
    .onStart(() => {
      'worklet';
      startPan(progress, startProgress);
    })
    .onUpdate((e) => {
      'worklet';
      dragPan(progress, startProgress, e.translationX, panelWidth);
    })
    .onEnd((e) => {
      'worklet';
      endPan(progress, setOpen, e.velocityX);
    });
}

// Meni se otvara: tastatura (npr. u chatu) se zatvara odmah, da ne smeta sidebaru.
function dismissKeyboard() {
  Keyboard.dismiss();
}

function startPan(progress: SharedValue<number>, startProgress: SharedValue<number>) {
  'worklet';
  cancelAnimation(progress);
  startProgress.value = progress.value;
  runOnJS(dismissKeyboard)();
}

function dragPan(progress: SharedValue<number>, startProgress: SharedValue<number>, dx: number, panelWidth: number) {
  'worklet';
  progress.value = Math.min(1, Math.max(0, startProgress.value + dx / panelWidth));
}

function endPan(progress: SharedValue<number>, setOpen: (value: boolean) => void, velocityX: number) {
  'worklet';
  const to = velocityX > 500 ? 1 : velocityX < -500 ? 0 : progress.value > 0.5 ? 1 : 0;
  // Vibracija samo kad prevlačenje zaista mijenja stanje (otvara ili zatvara meni).
  const wasOpen = progress.value > 0.5;
  if ((to === 1) !== wasOpen) runOnJS(hapticSwipe)();
  settleProgress(progress, setOpen, to);
}

interface Props {
  children: ReactNode;
}

export function AppDrawer({ children }: Props) {
  const { width } = useWindowDimensions();
  const { colors, scheme } = useTheme();
  const panelWidth = width * Layout.drawerWidthRatio;
  const progress = useSharedValue(0);
  const startProgress = useSharedValue(0);
  const [isOpen, setIsOpen] = useState(false);
  // Ref za getter (isOpen()): osvježava se nakon svake promjene stanja, ne u renderu.
  const isOpenRef = useRef(false);
  useEffect(() => {
    isOpenRef.current = isOpen;
  }, [isOpen]);
  // setIsOpen je stabilan (React), pa se prosljeđuje animaciji direktno.
  const setOpenState = setIsOpen;
  const pathname = usePathname();

  // Pozadina iza glavnog ekrana: ista boja kao sidebar (crna u tamnoj temi).
  const rootBg = colors.bg;
  // Glavni ekran: crn kad je meni zatvoren, a tamno siva (kao na slici 16) kad je otvoren.
  const mainOpenBg = scheme === 'dark' ? '#1C1C1E' : colors.bg;

  const open = useCallback(() => {
    dismissKeyboard();
    settleProgress(progress, setOpenState, 1);
  }, [progress, setOpenState]);
  const close = useCallback(() => settleProgress(progress, setOpenState, 0), [progress, setOpenState]);
  const toggle = useCallback(() => {
    if (progress.value <= 0.5) dismissKeyboard();
    settleProgress(progress, setOpenState, progress.value > 0.5 ? 0 : 1);
  }, [progress, setOpenState]);

  // Promjena rute zatvara meni (npr. odabir chata ili nova stavka).
  useEffect(() => {
    settleProgress(progress, setOpenState, 0);
  }, [pathname, progress, setOpenState]);

  // Android back: ako je meni otvoren, back ga zatvara umjesto da izađe iz ekrana.
  useEffect(() => {
    if (!isOpen) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      close();
      return true;
    });
    return () => sub.remove();
  }, [isOpen, close]);

  // Prevlačenje prstom: udesno otvara, ulijevo zatvara. Vertikalno skrolovanje ima prednost.
  const pan = useMemo(() => buildPan(progress, startProgress, panelWidth, setOpenState), [progress, startProgress, panelWidth, setOpenState]);

  // Glavni ekran: pomjera se udesno i dobija zaobljene lijeve uglove srazmjerno napretku.
  const mainStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(progress.value, [0, 1], [colors.bg, mainOpenBg]),
    transform: [{ translateX: progress.value * panelWidth }],
    borderTopLeftRadius: progress.value * RADIUS,
    borderBottomLeftRadius: progress.value * RADIUS,
  }));

  const api = useMemo<DrawerApi>(() => ({ open, close, toggle, isOpen: () => isOpenRef.current }), [open, close, toggle]);

  return (
    <DrawerContext.Provider value={api}>
      <DrawerOpenContext.Provider value={isOpen}>
        <View style={[styles.root, { backgroundColor: rootBg }]}>
          <View style={[styles.panel, { width: panelWidth, backgroundColor: colors.bg }]}>
            <DrawerContent />
          </View>
          <GestureDetector gesture={pan}>
            <Animated.View style={[styles.main, mainStyle]}>
              {children}
              {/* Dodirni sloj preko glavnog ekrana samo dok je meni otvoren: dodir zatvara meni. */}
              {isOpen ? <Pressable style={StyleSheet.absoluteFill} onPress={close} /> : null}
            </Animated.View>
          </GestureDetector>
        </View>
      </DrawerOpenContext.Provider>
    </DrawerContext.Provider>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    overflow: 'hidden',
  },
  panel: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
  },
  main: {
    flex: 1,
    overflow: 'hidden',
  },
});
