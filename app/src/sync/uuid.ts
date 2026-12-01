// UUID v4 za razgovore i poruke. Isti ID se čuva lokalno i na serveru (dual write), pa se zapisi poklapaju.
// expo-crypto daje kriptografski siguran generator (crypto.randomUUID nije pouzdan na svim motorima).
import { randomUUID } from 'expo-crypto';

export function newUuid(): string {
  return randomUUID();
}
