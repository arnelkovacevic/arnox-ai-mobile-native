// Provjera tokena: `Authorization: Bearer <token>`. Poređenje ide preko crypto.timingSafeEqual.
import { createHash, timingSafeEqual } from 'node:crypto';

// Oba niza se hashuju na istu dužinu (sha256), pa timingSafeEqual radi i kad se dužine razlikuju
// i ne otkriva dužinu tokena.
function digest(value: string): Buffer {
  return createHash('sha256').update(value, 'utf8').digest();
}

export function isAuthorized(header: string | undefined, expectedToken: string): boolean {
  if (!header) return false;
  const match = /^Bearer ([^\s]+)$/.exec(header);
  if (!match) return false;
  return timingSafeEqual(digest(match[1]), digest(expectedToken));
}
