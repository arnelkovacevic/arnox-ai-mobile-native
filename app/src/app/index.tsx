// Početni ekran: uvod (staklena kartica, naslovi, pilula "Počni"). Nema prijave.
import { useRouter } from 'expo-router';
import { AnimatedIntro } from '@/components/animated-intro';
import { useTheme } from '@/theme/theme';
import { View } from 'react-native';

export default function IntroScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <AnimatedIntro onStart={() => router.replace('/new')} />
    </View>
  );
}
