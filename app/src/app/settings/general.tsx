// Ekran "Generale" (kao u screenshotu): početni ekran, izgled i boja, nadimak, jezik,
// automatska ispravka i haptički odgovor. Izbori se odmah čuvaju.
import { useState } from 'react';
import { ScrollView, Text, View, Pressable as RNPressable } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LANGUAGES, useI18n, type Language, type TKey } from '@/i18n';
import { useActionSheet } from '@/components/overlays';
import { useTheme } from '@/theme/theme';
import { getFlag, getNickname, setFlag, setNickname, type AppearanceMode } from '@/storage/settings';
import { Ionicons } from '@expo/vector-icons';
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
  const [sticky, setSticky] = useState(getFlag('toastSticky', false));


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
          <ThemeRow mode={mode} onChange={setMode} label={t('generalAppearance')} />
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

        <Section footer={t('toastStickyHint')}>
          <ToggleRow
            label={t('toastSticky')}
            value={sticky}
            last
            onChange={(v) => {
              setSticky(v);
              setFlag('toastSticky', v);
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

// Red "Tema" sa tri ikonice (sistem, svijetla, tamna), kao na slici 7.
function ThemeRow({ mode, onChange, label }: { mode: AppearanceMode; onChange: (m: AppearanceMode) => void; label: string }) {
  const { colors } = useTheme();
  const styles = useSettingsStyles();
  const options: { key: AppearanceMode; icon: 'desktop-outline' | 'sunny-outline' | 'moon-outline' }[] = [
    { key: 'system', icon: 'desktop-outline' },
    { key: 'light', icon: 'sunny-outline' },
    { key: 'dark', icon: 'moon-outline' },
  ];
  return (
    <View style={[styles.rowWrap, styles.rowBorder]}>
      <View style={[styles.row, { justifyContent: 'space-between' }]}>
        <Text style={styles.rowLabel}>{label}</Text>
        <View style={{ flexDirection: 'row', backgroundColor: colors.surfaceHigh, borderRadius: 999, padding: 3 }}>
          {options.map((o) => {
            const active = mode === o.key;
            return (
              <RNPressable
                key={o.key}
                onPress={() => onChange(o.key)}
                accessibilityLabel={o.key}
                style={{
                  width: 34,
                  height: 30,
                  borderRadius: 999,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: active ? colors.bg : 'transparent',
                }}>
                <Ionicons name={o.icon} size={17} color={active ? colors.text : colors.textSecondary} />
              </RNPressable>
            );
          })}
        </View>
      </View>
    </View>
  );
}
