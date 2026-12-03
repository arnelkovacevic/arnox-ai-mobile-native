// Lokalna putanja slike priloga: iz lokalne kopije, ili preuzeta sa servera ako je nema.
import { useEffect, useState } from 'react';
import { getServerUrl } from '@/storage/settings';
import { loadToken } from '@/storage/token';
import { ensureLocalImage } from '@/attachments/image-files';

export function useLocalImage(serverId: number | undefined): string | null {
  const [uri, setUri] = useState<string | null>(null);
  useEffect(() => {
    if (serverId === undefined) return;
    let alive = true;
    void (async () => {
      const url = getServerUrl();
      const token = await loadToken().catch(() => null);
      if (!url || !token) return;
      try {
        const path = await ensureLocalImage(url, token, serverId);
        if (alive) setUri(path);
      } catch {
        // Bez slike ostaje prazan prikaz (nema sadržaja u logu).
      }
    })();
    return () => {
      alive = false;
    };
  }, [serverId]);
  return uri;
}
