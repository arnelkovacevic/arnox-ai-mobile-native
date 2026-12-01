// Admin: kod za povezivanje (ARX-…) sa servera. Kod se dobija sa servera (GET /pairing-code) i nikad se ne računa ovdje.
// Prikazuje se tekst koda, dugme "Kopiraj" i napomena da kod daje samo adresu servera.
import { useEffect, useState } from 'react';
import { ActivityIndicator, Dimensions, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import * as Clipboard from 'expo-clipboard';
import { CenteredDialog } from '@/components/centered-dialog';
import { useToast } from '@/components/overlays';
import { Radius, Type } from '@/constants/tokens';
import { useI18n, type TKey } from '@/i18n';
import { useTheme } from '@/theme/theme';
import { getServerUrl } from '@/storage/settings';
import { loadToken } from '@/storage/token';
import { getPairingCode, PairingApiError } from '@/api/pairing';

interface Props {
  visible: boolean;
  onClose: () => void;
}

type State = { kind: 'loading' } | { kind: 'ready'; code: string } | { kind: 'error'; key: TKey };

// Greška -> poruka (greška servera se ne prikazuje kao "nema veze").
function errorKey(err: unknown): TKey {
  if (err instanceof PairingApiError) {
    if (err.code === 'not_configured') return 'pairNotConfigured';
    if (err.code === 'network') return 'srvUnreachable';
    if (err.code === 'timeout') return 'srvTimeout';
    if (err.code === 'unauthorized') return 'calUnauthorized';
  }
  return 'srvError';
}

export function PairingCodeSheet({ visible, onClose }: Props) {
  const toast = useToast();
  const { t } = useI18n();
  const { colors } = useTheme();
  // Roditelj ponovo montira sheet pri svakom otvaranju, pa je početno stanje "učitavam".
  const [state, setState] = useState<State>({ kind: 'loading' });

  // Kod se traži kad se sheet otvori; zastarjeli odgovor se zanemaruje.
  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    void (async () => {
      const url = getServerUrl();
      const token = await loadToken().catch(() => null);
      if (!url || !token) {
        if (!cancelled) setState({ kind: 'error', key: 'serverNotConfigured' });
        return;
      }
      try {
        const res = await getPairingCode(url, token);
        if (!cancelled) setState({ kind: 'ready', code: res.code });
      } catch (err) {
        if (!cancelled) setState({ kind: 'error', key: errorKey(err) });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [visible]);

  const copy = async () => {
    if (state.kind !== 'ready') return;
    await Clipboard.setStringAsync(state.code);
    toast.show(t('pairCopied'));
  };

  return (
    <CenteredDialog visible={visible} title={t('pairSheetTitle')} onClose={onClose} minHeight={Dimensions.get('window').height * 0.62}>
      <View style={styles.wrap}>
        {state.kind === 'loading' ? (
          <View style={styles.center}>
            <ActivityIndicator color={colors.accent} />
            <Text style={[styles.hint, { color: colors.textSecondary }]}>{t('pairLoading')}</Text>
          </View>
        ) : null}

        {state.kind === 'error' ? <Text style={[styles.hint, { color: colors.text }]}>{t(state.key)}</Text> : null}

        {state.kind === 'ready' ? (
          <>
            {/* QR se prikazuje samo kad kod postoji; na webu samo tekst (QR se tamo ne renderuje). */}
            {Platform.OS !== 'web' ? (
              <View style={styles.qrWrap}>
                <QRCode value={state.code} size={220} color="#000000" backgroundColor="#FFFFFF" />
              </View>
            ) : (
              <Text style={[styles.hint, { color: colors.textSecondary }]}>{t('pairWebText')}</Text>
            )}
            <Text selectable style={[styles.code, { color: colors.text, borderColor: colors.border }]}>
              {state.code}
            </Text>
            <Pressable style={[styles.button, { backgroundColor: colors.accent }]} onPress={() => void copy()} accessibilityRole="button">
              <Text style={[styles.buttonText, { color: colors.accentText }]}>{t('pairCopy')}</Text>
            </Pressable>
            <Text style={[styles.hint, { color: colors.textSecondary }]}>{t('pairDisclaimer')}</Text>
          </>
        ) : null}
      </View>
    </CenteredDialog>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 14,
    paddingTop: 12,
    paddingBottom: 8,
  },
  center: {
    alignItems: 'center',
    gap: 10,
    paddingVertical: 16,
  },
  qrWrap: {
    alignSelf: 'center',
    padding: 12,
    borderRadius: Radius.card,
    backgroundColor: '#FFFFFF',
  },
  code: {
    fontSize: Type.body,
    fontWeight: '600',
    textAlign: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radius.card,
    padding: 14,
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
  hint: {
    fontSize: Type.small,
    textAlign: 'center',
  },
});
