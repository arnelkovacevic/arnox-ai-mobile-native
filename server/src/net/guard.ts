// Zaštita od SSRF-a za alat web_search: provjera URL-a i svih IP adresa na koje se host razrješava.
// Pravilo: odbij sve što nije javna adresa. Ako ijedna adresa hosta nije javna, odbij cijeli host.
import { isIP } from 'node:net';

export class WebError extends Error {
  constructor(
    public readonly code: string,
    public readonly params: Record<string, string | number> = {}
  ) {
    super(code);
    this.name = 'WebError';
  }
}

// Dozvoljeni portovi: samo standardni (80 za http, 443 za https).
const DEFAULT_PORTS: Record<string, string> = { 'http:': '80', 'https:': '443' };

// Parsira i provjerava URL po pravilima (samo http/https, bez korisnika i lozinke, standardni port).
export function parseHttpUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new WebError('invalid_url');
  }
  const defaultPort = DEFAULT_PORTS[url.protocol];
  if (!defaultPort) throw new WebError('unsupported_scheme');
  if (url.username !== '' || url.password !== '') throw new WebError('credentials_in_url');
  if (url.port !== '' && url.port !== defaultPort) throw new WebError('unsupported_port');
  if (url.hostname === '') throw new WebError('invalid_url');
  return url;
}

// URL.hostname za IPv6 vraća adresu u uglastim zagradama: [::1] -> ::1.
export function bareHost(url: URL): string {
  return url.hostname.startsWith('[') ? url.hostname.slice(1, -1) : url.hostname;
}

function ipv4Parts(ip: string): number[] | null {
  if (isIP(ip) !== 4) return null;
  return ip.split('.').map((p) => Number(p));
}

// Adrese koje nisu javne: loopback, privatne, link-local, CGNAT (Tailscale), multicast, rezervisane.
export function isBlockedAddress(ip: string): boolean {
  const v4 = ipv4Parts(ip);
  if (v4) {
    const [a, b] = v4;
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // 10/8
    if (a === 127) return true; // loopback
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64/10 (CGNAT, Tailscale)
    if (a === 169 && b === 254) return true; // link-local
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16/12
    if (a === 192 && b === 0) return true; // 192.0.0/24 (IETF)
    if (a === 192 && b === 168) return true; // 192.168/16
    if (a === 198 && (b === 18 || b === 19)) return true; // benchmark
    if (a >= 224) return true; // multicast i rezervisano (224/4, 240/4, 255.255.255.255)
    return false;
  }
  if (isIP(ip) !== 6) return true; // nije ni IPv4 ni IPv6: odbij
  const lower = ip.toLowerCase();
  if (lower === '::' || lower === '::1') return true; // nespecificirana i loopback
  // IPv4 mapirano u IPv6 (::ffff:1.2.3.4) i NAT64 (64:ff9b::/96): provjeri ugrađenu IPv4 adresu.
  const mapped = /^(?:::ffff:|64:ff9b::)(\d+\.\d+\.\d+\.\d+)$/.exec(lower);
  if (mapped) return isBlockedAddress(mapped[1]);
  // Isti oblik zapisan heksadecimalno: ::ffff:a00:1 ili 64:ff9b::a00:1.
  const hexMapped = /^(?:::ffff:|64:ff9b::)([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(lower);
  if (hexMapped) {
    const hi = Number.parseInt(hexMapped[1], 16);
    const lo = Number.parseInt(hexMapped[2], 16);
    return isBlockedAddress(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`);
  }
  const first = Number.parseInt(lower.split(':')[0] || '0', 16);
  if ((first & 0xfe00) === 0xfc00) return true; // fc00::/7 (unique local)
  if ((first & 0xffc0) === 0xfe80) return true; // fe80::/10 (link-local)
  if ((first & 0xff00) === 0xff00) return true; // ff00::/8 (multicast)
  if (lower.startsWith('2001:db8:') || lower === '2001:db8::') return true; // dokumentacija
  return false;
}
