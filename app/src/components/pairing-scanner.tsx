// Skener ARX koda (QR) kao pun ekran preko ekrana (bez nativnog modala, jer RN Modal zna zaključati ekran).
// Dozvola za kameru se traži kad se skener otvori. Bez dozvole: poruka, "Otvori postavke" i "Unesi ručno".
import { useEffect } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { Ionicons } from '@expo/vector-icons';
import { Radius, Type } from '@/constants/tokens';
import { useI18n } from '@/i18n';
import { useTheme } from '@/theme/theme';
import type { ScannerState } from '@/startup/scanner-state';

interface Props {
  state: ScannerState;
  // Ugrađen režim: skener zauzima dio dijaloga (ne preko cijelog ekrana), pa se vidi i napredak.
  embedded?: boolean;
  // Visina ugrađenog skenera (da kamera stane cijela u dijalog).
  height?: number;
  // Sirovi tekst prvog QR koda (obrada je u roditelju; jedan kod po otvaranju).
  onBarcode: (raw: string) => void;
  onClose: () => void;
  onRetry: () => void;
}

const GREEN = '#34C759';

export function PairingScanner({ state, embedded = false, height = 380, onBarcode, onClose, onRetry }: Props) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const [permission, requestPermission] = useCameraPermissions();

  // Dozvola se traži pri otvaranju skenera, ako je moguće ponovo pitati.
  useEffect(() => {
    if (permission && !permission.granted && permission.canAskAgain) void requestPermission();
  }, [permission, requestPermission]);

  const detected = state === 'detected' || state === 'checking' || state === 'done';

  return (
    <>
    <View style={[embedded ? styles.embedded : styles.overlay, embedded && { height }, { backgroundColor: '#000000' }]}>
      <View style={[styles.topBar, embedded && styles.topBarEmbedded]}>
        <Text style={styles.title}>{t('pairScanTitle')}</Text>
        <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel={t('close')} style={styles.closeButton}>
          <Ionicons name="close" size={22} color="#FFFFFF" />
        </Pressable>
      </View>

      {permission === null ? (
        <View style={styles.center}>
          <ActivityIndicator color="#FFFFFF" />
        </View>
      ) : null}

      {permission !== null && !permission.granted ? (
        <View style={styles.center}>
          <Text style={styles.message}>{t('pairNeedCamera')}</Text>
          <Pressable style={[styles.button, { backgroundColor: colors.accent }]} onPress={() => void Linking.openSettings()} accessibilityRole="button">
            <Text style={[styles.buttonText, { color: colors.accentText }]}>{t('pairOpenSettings')}</Text>
          </Pressable>
          <Pressable style={styles.linkButton} onPress={onClose} accessibilityRole="button">
            <Text style={[styles.linkText, { color: colors.accent }]}>{t('pairManual')}</Text>
          </Pressable>
        </View>
      ) : null}

      {permission !== null && permission.granted ? (
        <View style={styles.cameraWrap}>
          <CameraView
            style={StyleSheet.absoluteFill}
            facing="back"
            barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onBarcodeScanned={(result) => onBarcode(result.data)}
          />
          <View style={[styles.frame, { borderColor: detected ? GREEN : '#FFFFFF' }]} />
          {/* U ugrađenom režimu tekst je ispod kamere, u dijalogu (vidi dolje). */}
          {embedded ? null : <Text style={styles.hint}>{t('pairScanHint')}</Text>}

          {state === 'checking' ? (
            <View style={styles.panel}>
              <ActivityIndicator color="#FFFFFF" />
              <Text style={styles.message}>{t('pairChecking')}</Text>
            </View>
          ) : null}

          {state === 'invalid' ? (
            <View style={styles.panel}>
              <Text style={styles.message}>{t('pairInvalid')}</Text>
              <Pressable style={[styles.button, { backgroundColor: colors.accent }]} onPress={onRetry} accessibilityRole="button">
                <Text style={[styles.buttonText, { color: colors.accentText }]}>{t('pairRetry')}</Text>
              </Pressable>
            </View>
          ) : null}
        </View>
      ) : null}
      </View>
      {embedded ? <Text style={[styles.hintBelow, { color: colors.textSecondary }]}>{t('pairScanHint')}</Text> : null}
    </>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 200,
    elevation: 200,
  },
  // Ugrađeni skener: unutar dijaloga, zaobljen, fiksne visine.
  embedded: {
    height: 380,
    width: '100%',
    borderRadius: Radius.card,
    overflow: 'hidden',
  },
  topBarEmbedded: {
    paddingTop: 12,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 56,
    paddingBottom: 12,
  },
  title: {
    color: '#FFFFFF',
    fontSize: Type.title,
    fontWeight: '600',
  },
  closeButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.18)',
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
    paddingHorizontal: 24,
  },
  cameraWrap: {
    flex: 1,
    overflow: 'hidden',
  },
  frame: {
    position: 'absolute',
    alignSelf: 'center',
    top: '30%',
    width: 240,
    height: 240,
    borderWidth: 4,
    borderRadius: 16,
  },
  hintBelow: {
    marginTop: 10,
    textAlign: 'center',
    fontSize: Type.small,
  },
  hint: {
    position: 'absolute',
    bottom: 48,
    alignSelf: 'center',
    color: '#FFFFFF',
    fontSize: Type.small,
  },
  panel: {
    position: 'absolute',
    bottom: 96,
    left: 24,
    right: 24,
    alignItems: 'center',
    gap: 12,
    padding: 16,
    borderRadius: Radius.card,
    backgroundColor: 'rgba(0,0,0,0.7)',
  },
  message: {
    color: '#FFFFFF',
    fontSize: Type.body,
    textAlign: 'center',
  },
  button: {
    height: 52,
    minWidth: 220,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  buttonText: {
    fontSize: Type.title,
    fontWeight: '600',
  },
  linkButton: {
    paddingVertical: 6,
  },
  linkText: {
    fontSize: Type.body,
    fontWeight: '600',
  },
});
