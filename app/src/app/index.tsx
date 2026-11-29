// Početni ekran: animirani intro i dugme za ulaz u chat. Nema prijave.
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AnimatedIntro } from '@/components/animated-intro';
import { Radius, Type } from '@/constants/tokens';
import { useTheme } from '@/theme/theme';
import { useI18n } from '@/i18n';

export default function IntroScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const { t } = useI18n();
  return (
    <View style={[styles.page, { backgroundColor: colors.bg }]}>
      <AnimatedIntro />
      <Pressable
        style={[styles.button, { backgroundColor: colors.accent }]}
        onPress={() => router.replace('/new')}>
        <Text style={[styles.buttonText, { color: colors.accentText }]}>{t('start')}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
    paddingBottom: 60,
    justifyContent: 'flex-end',
    paddingHorizontal: 24,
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
});
