// Pokreće sinkronizaciju: pri startu, pri povratku u aplikaciju, kad se mreža vrati i periodično (za pauze).
// Ništa ne prikazuje. Greška se prikazuje jednom kao Toast (u engine-u).
import { useEffect } from 'react';
import { AppState } from 'react-native';
import * as Network from 'expo-network';
import { useSQLiteContext } from '@/db';
import { useToast } from '@/components/overlays';
import { useI18n } from '@/i18n';
import { runSync } from './engine';
import { pullSync } from './pull';

const POLL_MS = 15_000;

export function SyncRunner() {
  const db = useSQLiteContext();
  const toast = useToast();
  const { t } = useI18n();

  useEffect(() => {
    let running = false;
    let wasConnected: boolean | null = null;
    const onFailed = () => toast.show(t('syncLater'));

    // Jedan prolaz: šalje red, pa povlači promjene. Ne preklapa se sa prethodnim.
    const runAll = async () => {
      if (running) return;
      running = true;
      try {
        await runSync(db, onFailed);
        await pullSync(db);
      } catch {
        // Greške se ne prikazuju sirove; sljedeći prolaz ih ponovo pokušava.
      } finally {
        running = false;
      }
    };

    // Praćenje mreže: kad se veza vrati, odmah se pokreće prolaz.
    const poll = async () => {
      try {
        const state = await Network.getNetworkStateAsync();
        const connected = state.isConnected === true && state.isInternetReachable !== false;
        if (connected && wasConnected === false) void runAll();
        wasConnected = connected;
      } catch {
        wasConnected = null;
      }
    };

    void runAll();
    const timer = setInterval(() => {
      void poll();
      void runAll();
    }, POLL_MS);
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') void runAll();
    });
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [db, t, toast]);

  return null;
}
