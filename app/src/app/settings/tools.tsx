// Ekran "Alati" (Postavke → Personalizuj → Alati): pretraga na webu (odobrenje i način korištenja) i uključenost
// ostalih alata. Postavke se čuvaju na serveru odmah. Razgovor se i dalje može uključiti ili isključiti u meniju "+".
import { useEffect, useState } from 'react';
import { Platform, ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useI18n, type TKey } from '@/i18n';
import { useToast } from '@/components/overlays';
import { Row, Section, SettingsHeader, ToggleRow, useSettingsStyles } from '@/components/settings-ui';
import { getServerUrl } from '@/storage/settings';
import { loadToken } from '@/storage/token';
import { getToolSettings, saveToolSettings, ToolsApiError, type ToolSettings } from '@/api/tools';

function errorKey(err: unknown): TKey {
  if (err instanceof ToolsApiError) {
    if (err.code === 'network' || err.code === 'timeout') return 'profileNetwork';
    if (err.code === 'unauthorized') return 'calUnauthorized';
  }
  return 'errorGeneric';
}

// Oznake pristupa webu (iste kao kod kalendara).
const WEB_ACCESS_KEY: Record<'never' | 'ask' | 'always', TKey> = { never: 'calNever', ask: 'calAsk', always: 'calAlways' };

export default function ToolsSettingsScreen() {
  const router = useRouter();
  const toast = useToast();
  const { t } = useI18n();
  const { top, bottom } = useSafeAreaInsets();
  const styles = useSettingsStyles();
  const [state, setState] = useState<ToolSettings | null>(null);

  // Učitavanje postavki sa servera kad se ekran otvori.
  useEffect(() => {
    let active = true;
    void (async () => {
      const url = getServerUrl();
      const token = await loadToken().catch(() => null);
      if (!url || !token) return;
      try {
        const s = await getToolSettings(url, token);
        if (active) setState(s);
      } catch (err) {
        toast.show(t(errorKey(err)), 'error');
      }
    })();
    return () => {
      active = false;
    };
  }, [toast, t]);

  // Promjena se odmah prikazuje i šalje serveru; na grešku se vraća stanje sa servera.
  const change = async (patch: Partial<ToolSettings>) => {
    if (!state) return;
    const next = { ...state, ...patch };
    setState(next);
    const url = getServerUrl();
    const token = await loadToken().catch(() => null);
    if (!url || !token) return;
    try {
      setState(await saveToolSettings(url, token, next));
    } catch (err) {
      toast.show(t(errorKey(err)), 'error');
      try {
        setState(await getToolSettings(url, token));
      } catch {
        // Bez veze ostaje posljednje prikazano stanje.
      }
    }
  };


  if (Platform.OS === 'web') {
    return (
      <View style={[styles.page, { paddingTop: top + 8 }]}>
        <SettingsHeader title={t('toolsTitle')} leftIcon="chevron-back" onLeft={() => router.back()} />
      </View>
    );
  }

  return (
    <View style={[styles.page, { paddingTop: top + 8 }]}>
      <SettingsHeader title={t('toolsTitle')} leftIcon="chevron-back" onLeft={() => router.back()} />
      <ScrollView contentContainerStyle={{ paddingTop: 6, paddingBottom: bottom + 24 }}>
        {state ? (
          <>
            <Section title={t('toolsWebTitle')}>
              <Row
                label={t('toolsWebTitle')}
                subtitle={t(WEB_ACCESS_KEY[state.web_access])}
                icon="globe-outline"
                chevron
                onPress={() => router.push('/settings/tools-web')}
                last
              />
            </Section>

            <Section title={t('toolsOtherTitle')} footer={t('toolsOtherFooter')}>
              <ToggleRow label={t('toolsNowLabel')} value={state.now_enabled} onChange={(v) => void change({ now_enabled: v })} />
              <ToggleRow label={t('toolsCalcLabel')} value={state.calc_enabled} onChange={(v) => void change({ calc_enabled: v })} />
              <ToggleRow label={t('toolsAttachLabel')} value={state.attachments_enabled} onChange={(v) => void change({ attachments_enabled: v })} last />
            </Section>
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}
