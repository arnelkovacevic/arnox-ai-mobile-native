// Čista logika: koji spremnik se koristi za token. Nema uvoza nativnih modula,
// pa se testira u Jestu.

export type TokenBackend = 'secure-store' | 'web-dev-local';

// Na iOS i Androidu token ide u expo-secure-store (Keychain / Keystore).
// Na webu nema sigurnog spremnika: koristi se localStorage SAMO za razvoj.
export function chooseTokenBackend(os: string): TokenBackend {
  return os === 'web' ? 'web-dev-local' : 'secure-store';
}

// Provjera i normalizacija adrese servera. Vraća null ako adresa nije ispravna.
export function normalizeServerUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (!/^https?:\/\//i.test(trimmed)) return null;
  try {
    const url = new URL(trimmed);
    if (!url.hostname) return null;
    // Bez završnog slasha i bez query/hash dijela.
    return `${url.protocol}//${url.host}${url.pathname.replace(/\/+$/, '')}`;
  } catch {
    return null;
  }
}
