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

// Adresa koju korisnik upiše (Početni tok i Postavke). Dodaje "http://" ako nema sheme, uklanja razmake i
// završni "/". Adresa bez porta se odbija (osim https, gdje je port 443): server radi na nestandardnom portu.
export type ServerAddressReason = 'empty' | 'format' | 'port';
export type ServerAddressResult = { ok: true; url: string } | { ok: false; reason: ServerAddressReason };

export function parseServerAddress(raw: string): ServerAddressResult {
  const compact = raw.replace(/\s+/g, '');
  if (!compact) return { ok: false, reason: 'empty' };
  // Druga shema (ftp://, ws://...) nije podržana: odmah je format greška, ne dodaje se http:// ispred.
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(compact) && !/^https?:\/\//i.test(compact)) return { ok: false, reason: 'format' };
  const withScheme = /^https?:\/\//i.test(compact) ? compact : `http://${compact}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    return { ok: false, reason: 'format' };
  }
  if (!/^(\[[0-9a-f:.]+\]|[a-z0-9.-]+)$/i.test(url.hostname)) return { ok: false, reason: 'format' };
  if (url.search !== '' || url.hash !== '') return { ok: false, reason: 'format' };
  if (url.port === '' && url.protocol !== 'https:') return { ok: false, reason: 'port' };
  return { ok: true, url: `${url.protocol}//${url.host}${url.pathname.replace(/\/+$/, '')}` };
}
