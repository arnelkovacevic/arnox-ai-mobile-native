// Stack Postavki (modal). Svaki ekran ima vlastitu gornju traku, kao u screenshotima.
import { Stack } from 'expo-router';
import { useTheme } from '@/theme/theme';

export default function SettingsLayout() {
  const { colors } = useTheme();
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }} />
  );
}
