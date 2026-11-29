// Root layout: gesta, baza, tema, overlay-i i navigacija.
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { DATABASE_NAME, SQLiteProvider, onDatabaseInit } from '@/db';
import { AppOverlays } from '@/components/overlays';
import { ThemeProvider, useTheme } from '@/theme/theme';
import { I18nProvider, useI18n } from '@/i18n';

function ThemedStack() {
  const { scheme, colors } = useTheme();
  useI18n(); // ponovno iscrtavanje pri promjeni jezika
  return (
    <>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <Stack screenOptions={{ contentStyle: { backgroundColor: colors.bg } }}>
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="(drawer)" options={{ headerShown: false }} />
        <Stack.Screen name="hub" options={{ headerShown: false, presentation: 'card' }} />
        {/* Postavke su obični ekran (ne native modal): RN overlay-i (dijalog, toast, izbornik)
            ostaju vidljivi i reagују na dodir. Kao native modal mogli su ostati ispod ekrana. */}
        <Stack.Screen name="settings" options={{ headerShown: false, presentation: 'card' }} />
      </Stack>
    </>
  );
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SQLiteProvider databaseName={DATABASE_NAME} onInit={onDatabaseInit}>
        <ThemeProvider>
          <I18nProvider>
            <AppOverlays>
              <ThemedStack />
            </AppOverlays>
          </I18nProvider>
        </ThemeProvider>
      </SQLiteProvider>
    </GestureHandlerRootView>
  );
}
