// Čista logika početnog toka (testira se u Jestu, bez mreže i bez ekrana).
// Redoslijed: adresa servera -> provjera veze (/ping) -> sesija (prijava ili chat).
import type { TKey } from '@/i18n';
import { parseServerAddress, type ServerAddressReason } from '@/storage/backend';
import type { PingReason, PingResult } from '@/api/ping';
import { decodePairingCode, type PairingReason } from '@/startup/pairing-code';

export type StartupStep = 'server_setup' | 'login' | 'chat';

// Ako adresa nije spremljena, ide se na unos adrese. Bez važeće sesije ide se na prijavu.
export function nextStartupStep(state: { serverSaved: boolean; sessionValid: boolean }): StartupStep {
  if (!state.serverSaved) return 'server_setup';
  if (!state.sessionValid) return 'login';
  return 'chat';
}

// Poruka za pogrešnu adresu (prije bilo kakve mreže).
export function addressErrorKey(reason: ServerAddressReason): TKey {
  switch (reason) {
    case 'empty':
      return 'srvEmpty';
    case 'port':
      return 'srvPort';
    default:
      return 'srvFormat';
  }
}

// Poruka za neuspjelu provjeru veze.
export function pingErrorKey(reason: PingReason): TKey {
  switch (reason) {
    case 'unreachable':
      return 'srvUnreachable';
    case 'timeout':
      return 'srvTimeout';
    case 'not-arnox':
      return 'srvNotArnox';
    default:
      return 'srvError';
  }
}

export type ConnectResult = { ok: true; url: string } | { ok: false; key: TKey };

// Unos adrese: normalizacija, pa provjera /ping, pa spremanje. Adresa se SPREMA tek nakon uspješne provjere.
export async function connectServer(
  raw: string,
  deps: { ping: (url: string) => Promise<PingResult>; save: (url: string) => void }
): Promise<ConnectResult> {
  const addr = parseServerAddress(raw);
  if (!addr.ok) return { ok: false, key: addressErrorKey(addr.reason) };
  const ping = await deps.ping(addr.url);
  if (!ping.ok) return { ok: false, key: pingErrorKey(ping.reason) };
  deps.save(addr.url);
  return { ok: true, url: addr.url };
}

// Poruka za neispravan ARX kod (prije bilo kakve mreže).
export function pairingErrorKey(_reason: PairingReason): TKey {
  return 'pairBadCode';
}

// Povezivanje kodom: dekodiranje, pa ista provjera /ping i spremanje kao za ručnu adresu.
export async function connectWithCode(
  raw: string,
  deps: { ping: (url: string) => Promise<PingResult>; save: (url: string) => void }
): Promise<ConnectResult> {
  const decoded = decodePairingCode(raw);
  if (!decoded.ok) return { ok: false, key: pairingErrorKey(decoded.reason) };
  return connectServer(decoded.url, deps);
}
