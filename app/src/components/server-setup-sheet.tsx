// Povezivanje sa serverom (korak 2 početnog toka). Glavni put je kod za povezivanje (ARX-…);
// ručna adresa je rezerva. Skener QR koda je u istom dijalogu. Forma je zaključana dok traje provjera;
// adresa se sprema tek kad /ping potvrdi Arnox server.
import { useRef, useReducer, useState } from 'react';
import { ActivityIndicator, Dimensions, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { CenteredDialog } from '@/components/centered-dialog';
import { AuthField } from '@/components/auth-field';
import { PairingScanner } from '@/components/pairing-scanner';
import { useToast } from '@/components/overlays';
import { Radius, Type } from '@/constants/tokens';
import { useI18n } from '@/i18n';
import { useTheme } from '@/theme/theme';
import { pingServer } from '@/api/ping';
import { getServerUrl, setServerUrl } from '@/storage/settings';
import { connectServer, connectWithCode } from '@/startup/startup-flow';
import { parseScannedPairingCode } from '@/startup/pairing-code';
import { scannerReducer } from '@/startup/scanner-state';

export type SetupMode = 'code' | 'address';

interface Props {
  visible: boolean;
  // Početni režim pri otvaranju: kod (DA) ili ručna adresa (NE).
  mode: SetupMode;
  onClose: () => void;
  // Poziva se kad je server provjeren i spremljen.
  onSaved: (url: string) => void;
}

export function ServerSetupSheet({ visible, mode: initialMode, onClose, onSaved }: Props) {
  const toast = useToast();
  const { t } = useI18n();
  const { colors } = useTheme();
  // Roditelj ponovo montira sheet pri svakom otvaranju (key), pa forma kreće čista u početnom režimu.
  const [mode, setMode] = useState<SetupMode>(initialMode);
  const [codeValue, setCodeValue] = useState('');
  const [addressValue, setAddressValue] = useState(() => getServerUrl() ?? '');
  const [busy, setBusy] = useState(false);
  // Skener QR koda: stanje po scannerReducer-u. Jedan kod po otvaranju (zaključavanje do pokušaja ponovo).
  const [scan, dispatchScan] = useReducer(scannerReducer, 'idle');
  const scanLock = useRef(false);

  const deps = { ping: (url: string) => pingServer(url), save: (url: string) => setServerUrl(url) };

  const submit = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const result = mode === 'code' ? await connectWithCode(codeValue, deps) : await connectServer(addressValue, deps);
      if (!result.ok) {
        toast.show(t(result.key), 'error');
        return;
      }
      toast.show(t('srvConnected'));
      onSaved(result.url);
    } finally {
      setBusy(false);
    }
  };

  const openScanner = () => {
    scanLock.current = false;
    dispatchScan({ type: 'open' });
  };

  const closeScanner = () => dispatchScan({ type: 'close' });

  const retryScanner = () => {
    scanLock.current = false;
    dispatchScan({ type: 'retry' });
  };

  // Provjera adrese iz QR koda (isto kao ručni unos); uspjeh zatvara skener i nastavlja, neuspjeh vraća na korak 2.
  const checkScanned = async (url: string) => {
    dispatchScan({ type: 'check' });
    const result = await connectServer(url, deps);
    if (!result.ok) {
      dispatchScan({ type: 'check-fail' });
      toast.show(t(result.key), 'error');
      dispatchScan({ type: 'close' });
      return;
    }
    dispatchScan({ type: 'check-ok' });
    toast.show(t('pairOk'));
    dispatchScan({ type: 'close' });
    onSaved(result.url);
  };

  const onScanned = (raw: string) => {
    if (scanLock.current) return;
    scanLock.current = true;
    const parsed = parseScannedPairingCode(raw);
    if (!parsed.ok) {
      dispatchScan({ type: 'detect-invalid' });
      return;
    }
    dispatchScan({ type: 'detect-valid' });
    void checkScanned(parsed.url);
  };

  const isCode = mode === 'code';
  const scanning = scan !== 'idle' && Platform.OS !== 'web';

  return (
    // Forma ima visinu sadržaja; kad se otvori skener, dijalog se proširi da kamera stane cijela.
    <CenteredDialog
      visible={visible}
      title={t('srvSetupTitle')}
      onClose={onClose}
      minHeight={scanning ? Dimensions.get('window').height * 0.8 : undefined}>
      {scanning ? (
        // Skener je u istom dijalogu: vidi se kamera, okvir i napredak provjere.
        <PairingScanner
          embedded
          height={Dimensions.get('window').height * 0.55}
          state={scan}
          onBarcode={onScanned}
          onClose={closeScanner}
          onRetry={retryScanner}
        />
      ) : (
        <View style={styles.wrap}>
          <Text style={[styles.label, { color: colors.textSecondary }]}>{t(isCode ? 'pairCodeLabel' : 'srvLabel')}</Text>
          <View style={styles.fieldRow}>
            <View style={styles.fieldGrow}>
              <AuthField
                value={isCode ? codeValue : addressValue}
                onChangeText={isCode ? setCodeValue : setAddressValue}
                placeholder={t(isCode ? 'pairCodeExample' : 'srvExample')}
                keyboardType={isCode ? 'default' : 'url'}
                autoCapitalize={isCode ? 'characters' : 'none'}
                autoCorrect={false}
                editable={!busy}
                returnKeyType="done"
                onSubmitEditing={() => void submit()}
              />
            </View>
            {isCode && Platform.OS !== 'web' ? (
              <Pressable
                style={[styles.qrButton, { borderColor: colors.accent }]}
                onPress={openScanner}
                disabled={busy}
                accessibilityRole="button"
                accessibilityLabel={t('pairScanButton')}>
                <Ionicons name="qr-code-outline" size={22} color={colors.text} />
              </Pressable>
            ) : null}
          </View>
          <Pressable
            style={[styles.button, { backgroundColor: colors.accent, opacity: busy ? 0.7 : 1 }]}
            onPress={() => void submit()}
            disabled={busy}
            accessibilityRole="button"
            accessibilityState={{ busy, disabled: busy }}>
            {busy ? (
              <ActivityIndicator color={colors.accentText} />
            ) : (
              <Text style={[styles.buttonText, { color: colors.accentText }]}>{t(isCode ? 'pairConnect' : 'srvSubmit')}</Text>
            )}
          </Pressable>
          <Pressable style={styles.switchLink} onPress={() => setMode(isCode ? 'address' : 'code')} disabled={busy} accessibilityRole="button">
            <Text style={[styles.switchText, { color: colors.accent }]}>{t(isCode ? 'pairUseAddress' : 'pairUseCode')}</Text>
          </Pressable>
        </View>
      )}
    </CenteredDialog>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 12,
    paddingTop: 12,
    paddingBottom: 8,
  },
  label: {
    fontSize: Type.small,
  },
  fieldRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  fieldGrow: {
    flex: 1,
  },
  qrButton: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  button: {
    height: 52,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: {
    fontSize: Type.title,
    fontWeight: '600',
  },
  switchLink: {
    alignItems: 'center',
    paddingVertical: 6,
  },
  switchText: {
    fontSize: Type.small,
    fontWeight: '600',
  },
});
