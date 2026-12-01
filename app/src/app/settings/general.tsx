// Ekran "Generale" (kao u screenshotu): početni ekran, izgled i boja, nadimak, jezik,
// automatska ispravka i haptički odgovor. Izbori se odmah čuvaju.
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, Pressable as RNPressable, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LANGUAGES, useI18n, type Language, type TKey } from '@/i18n';
import { useActionSheet, useToast } from '@/components/overlays';
import { useTheme } from '@/theme/theme';
import { getFlag, getServerUrl, setFlag, type AppearanceMode } from '@/storage/settings';
import { loadToken } from '@/storage/token';
import { patchProfile } from '@/api/profile';
import { useProfile } from '@/profile/use-profile';
import { notifyProfileChanged } from '@/profile/profile-store';
import { ACCENT_IDS, ACCENTS, type AccentId } from '@/theme/accents';
import { bubbleGrid } from '@/theme/bubbles';
import { BottomSheet } from '@/components/bottom-sheet';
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
  const { mode, setMode, accent, setAccent, colors, scheme, bubble, setBubble } = useTheme();
  const sheet = useActionSheet();
  const toast = useToast();
  const { width: screenWidth } = useWindowDimensions();
  // Ćelija palete: 10 kolona u širini izbornika.
  const cell = Math.floor((screenWidth - 64) / 10) - 2;

  // Nadimak je na serveru: čuva se nakon kratkog zastoja pisanja (vidi useEffect ispod).
  const { profile, reload } = useProfile();
  const [nickEdit, setNickEdit] = useState<string | null>(null);
  const nickname = nickEdit ?? profile?.nickname ?? '';
  const setNicknameState = setNickEdit;
  const [autocorrect, setAutocorrect] = useState(getFlag('autocorrect', true));
  const [haptics, setHaptics] = useState(getFlag('haptics', true));
  const [sticky, setSticky] = useState(getFlag('toastSticky', false));
  const [accentOpen, setAccentOpen] = useState(false);
  const [bubbleOpen, setBubbleOpen] = useState(false);
  const accentNames: Record<AccentId, TKey> = {
    blue: 'accentBlue',
    purple: 'accentPurple',
    red: 'accentRed',
    green: 'accentGreen',
    orange: 'accentOrange',
  };


  // Čuvanje nadimka na serveru: 800 ms nakon zadnje izmjene, samo ako se razlikuje od sačuvanog.
  useEffect(() => {
    if (nickEdit === null || profile === null || nickEdit === profile.nickname) return;
    const timer = setTimeout(() => {
      void (async () => {
        const url = getServerUrl();
        const token = await loadToken().catch(() => null);
        if (!url || !token) return;
        try {
          await patchProfile(url, token, { nickname: nickEdit });
          await reload();
          notifyProfileChanged();
        } catch {
          toast.show(t('profileError'), 'error');
        }
      })();
    }, 800);
    return () => clearTimeout(timer);
  }, [nickEdit, profile, reload, t, toast]);

  // Izbor jezika: odmah se primjenjuje, a snima se na serveru (jezik je vezan za korisnika).
  const pickLanguage = () => {
    sheet.show({
      title: t('generalLanguage'),
      cancelText: t('cancel'),
      items: LANGUAGES.map((code) => ({
        label: t(LANGUAGE_KEYS[code]),
        onPress: () => void chooseLanguage(code),
      })),
    });
  };

  const chooseLanguage = async (code: Language) => {
    setLanguage(code);
    const url = getServerUrl();
    const token = await loadToken().catch(() => null);
    if (!url || !token) return;
    try {
      await patchProfile(url, token, { language: code });
      notifyProfileChanged();
    } catch {
      toast.show(t('profileError'), 'error');
    }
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
          <AccentRow
            onPress={() => setAccentOpen(true)}
            label={t('generalAccent')}
            dot={colors.accent}
            name={t(accentNames[accent])}
          />
          <AccentRow
            onPress={() => setBubbleOpen(true)}
            label={t('generalBubble')}
            dot={colors.bubble}
            name={bubble ?? t('bubbleDefault')}
          />
        </Section>

        <Section title={t('generalNickname')} footer={t('generalNicknameHint')}>
          <InputRow
            label={t('generalNickname')}
            value={nickname}
            placeholder={t('generalNicknamePlaceholder')}
            onChangeText={(text) => {
              setNicknameState(text);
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

      <BottomSheet visible={accentOpen} title={t('generalAccent')} onClose={() => setAccentOpen(false)}>
        {ACCENT_IDS.map((id) => {
          const selected = id === accent;
          return (
            <Pressable
              key={id}
              style={[styles.rowWrap, { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 }]}
              onPress={() => {
                setAccent(id);
                setAccentOpen(false);
              }}>
              <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: ACCENTS[id][scheme] }} />
              <Text style={[styles.rowLabel, { flex: 1 }]}>{t(accentNames[id])}</Text>
              {selected ? <Ionicons name="checkmark" size={20} color={colors.accent} /> : null}
            </Pressable>
          );
        })}
      </BottomSheet>

      <BottomSheet visible={bubbleOpen} title={t('generalBubble')} onClose={() => setBubbleOpen(false)}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingVertical: 12, justifyContent: 'center' }}>
          {bubbleGrid().map((hex) => (
            <BubbleSwatch key={hex} size={cell} selected={bubble === hex} color={hex} onPress={() => pickBubble(hex)} />
          ))}
        </View>
        <Pressable style={{ paddingVertical: 14, alignItems: 'center' }} onPress={() => pickBubble(null)}>
          <Text style={{ color: colors.accent, fontSize: 17 }}>{t('bubbleReset')}</Text>
        </Pressable>
      </BottomSheet>
    </View>
  );

  function pickBubble(hex: string | null) {
    setBubble(hex);
    setBubbleOpen(false);
  }
}

// Krug u boji poruke; izabrani ima prsten u boji naglaska.
function BubbleSwatch({ color, selected, size, onPress }: { color: string; selected: boolean; size: number; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        padding: 2,
        borderWidth: 2,
        borderColor: selected ? colors.accent : 'transparent',
      }}>
      <View style={{ flex: 1, borderRadius: size / 2, backgroundColor: color, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border }} />
    </Pressable>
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

// Red "Boja naglaska": tačka u trenutnoj boji i naziv. Klik otvara izbor od pet boja.
function AccentRow({ label, onPress, dot, name }: { label: string; onPress: () => void; dot: string; name: string }) {
  const { colors } = useTheme();
  const styles = useSettingsStyles();
  return (
    <View style={[styles.rowWrap, styles.rowBorder]}>
      <Pressable style={styles.row} onPress={onPress}>
        <Text style={[styles.rowLabel, { flex: 1 }]}>{label}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Text style={{ color: colors.textSecondary, fontSize: 16 }}>{name}</Text>
          <View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: dot }} />
        </View>
      </Pressable>
    </View>
  );
}

