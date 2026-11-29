// Ekran "Generale" (kao u screenshotu): početni ekran, izgled i boja, nadimak, jezik,
// automatska ispravka i haptički odgovor. Izbori se odmah čuvaju.
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LANGUAGES, useI18n, type Language, type TKey } from '@/i18n';
import { useActionSheet } from '@/components/overlays';
import { useTheme } from '@/theme/theme';
import { getFlag, getNickname, setFlag, setNickname, type AppearanceMode } from '@/storage/settings';
import {
  InputRow,
  Row,
  Section,
  SettingsHeader,
  ToggleRow,
  useSettingsStyles,
} from '@/components/settings-ui';

const LANGUAGE_KEYS: Record<Language, TKey> = {
  bs: 'langBs',
  en: 'langEn',
  it: 'langIt',
  de: 'langDe',
};

export default function GeneralSettings() {
  const router = useRouter();
  const { top, bottom } = useSafeAreaInsets();
  const styles = useSettingsStyles();
  const { t, lang, setLanguage } = useI18n();
  const { mode, setMode } = useTheme();
  const sheet = useActionSheet();

  const [nickname, setNicknameState] = useState(getNickname());
  const [autocorrect, setAutocorrect] = useState(getFlag('autocorrect', true));
  const [haptics, setHaptics] = useState(getFlag('haptics', true));

  const appearanceKeys: Record<AppearanceMode, TKey> = {
    system: 'themeSystem',
    light: 'themeLight',
    dark: 'themeDark',
  };

  const pickAppearance = () => {
    sheet.show({
      title: t('generalAppearance'),
      cancelText: t('cancel'),
      items: (['system', 'light', 'dark'] as AppearanceMode[]).map((m) => ({
        label: t(appearanceKeys[m]),
        onPress: () => setMode(m),
      })),
    });
  };

  const pickLanguage = () => {
    sheet.show({
      title: t('generalLanguage'),
      cancelText: t('cancel'),
      items: LANGUAGES.map((code) => ({
        label: t(LANGUAGE_KEYS[code]),
        onPress: () => setLanguage(code),
      })),
    });
  };

  return (
    <View style={[styles.page, { paddingTop: top + 8 }]}>
      <SettingsHeader title={t('navGeneral')} leftIcon="chevron-back" onLeft={() => router.back()} />
      <ScrollView contentContainerStyle={{ paddingTop: 6, paddingBottom: bottom + 24 }}>
        <Section footer={t('generalStartHint')}>
          <Row label={t('generalStartScreen')} value={t('generalStartChat')} disabled last />
        </Section>

        <Section>
          <Row label={t('generalAppearance')} value={t(appearanceKeys[mode])} onPress={pickAppearance} />
          <Row label={t('generalAccent')} value={t('accentBlue')} disabled last />
        </Section>

        <Section title={t('generalNickname')} footer={t('generalNicknameHint')}>
          <InputRow
            label={t('generalNickname')}
            value={nickname}
            placeholder={t('generalNicknamePlaceholder')}
            onChangeText={(text) => {
              setNicknameState(text);
              setNickname(text);
            }}
            last
          />
        </Section>

        <Section>
          <Row label={t('generalLanguage')} value={t(LANGUAGE_KEYS[lang])} onPress={pickLanguage} />
          <ToggleRow
            label={t('generalAutocorrect')}
            value={autocorrect}
            last
            onChange={(v) => {
              setAutocorrect(v);
              setFlag('autocorrect', v);
            }}
          />
        </Section>

        <Section>
          <ToggleRow
            label={t('generalHaptics')}
            value={haptics}
            last
            onChange={(v) => {
              setHaptics(v);
              setFlag('haptics', v);
            }}
          />
        </Section>
      </ScrollView>
    </View>
  );
}
