// Root layout: gesta, baza, tema, overlay-i i navigacija.
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { Platform } from 'react-native';

import { DATABASE_NAME, SQLiteProvider, onDatabaseInit } from '@/db';
import { AppOverlays } from '@/components/overlays';
import { SyncRunner } from '@/sync/sync-runner';
import { CalendarBridgeRunner } from '@/calendar/bridge-runner';
import { ThemeProvider, useTheme } from '@/theme/theme';
import { I18nProvider, useI18n } from '@/i18n';

// Web: SQLite (wa-sqlite) traži izolovan kontekst (COOP/COEP). Razvojni server ih ne šalje na korijenskoj
// stranici "/", a šalje ih na ostalim rutama. Zato se korisnik jednom preusmjeri na /new.
// Zaštita od petlje: preusmjeravanje se radi samo jednom po tabu.
if (Platform.OS === 'web' && typeof window !== 'undefined' && !window.crossOriginIsolated) {
  if (window.location.pathname === '/' && !window.sessionStorage.getItem('arnox-isolation-redirect')) {
    window.sessionStorage.setItem('arnox-isolation-redirect', '1');
    window.location.replace('/new');
  }
}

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
              <SyncRunner />
              <CalendarBridgeRunner />
              <ThemedStack />
            </AppOverlays>
          </I18nProvider>
        </ThemeProvider>
      </SQLiteProvider>
    </GestureHandlerRootView>
  );
}
