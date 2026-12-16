// Brojač poziva Brave pretrage po mjesecu. Čuva se u JSON fajlu u data/ (nije u gitu), pa preživljava restart.
// Broji pozive koje šalje ovaj server, uključujući neuspjele. Stvarni kredit je na Brave sajtu.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

// Besplatni mjesečni dio po planu Search: 5 USD = oko 1.000 pretraga.
export const WEB_FREE_PER_MONTH = 1000;

export interface WebUsageSnapshot {
  month: string;
  searches: number;
  // Datum prvog brojanja u ovom mjesecu (GGGG-MM-DD), null dok nema poziva.
  since: string | null;
}

// Ključ mjeseca u lokalnom vremenu servera, npr. "2026-12".
export function monthKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

// Datum u lokalnom vremenu servera, npr. "2026-12-10".
export function dayKey(d: Date): string {
  return `${monthKey(d)}-${String(d.getDate()).padStart(2, '0')}`;
}

export class WebUsage {
  private state: WebUsageSnapshot;

  constructor(
    private readonly path: string,
    private readonly now: () => Date = () => new Date()
  ) {
    this.state = this.load();
  }

  // Jedan poziv pretrage. Mjesec se mijenja automatski (brojač kreće od nule).
  record(): void {
    this.rollover();
    this.state.searches += 1;
    // Prvi poziv u mjesecu bilježi datum početka brojanja.
    this.state.since ??= dayKey(this.now());
    this.save();
  }

  snapshot(): WebUsageSnapshot {
    this.rollover();
    return { ...this.state };
  }

  private rollover(): void {
    const month = monthKey(this.now());
    if (this.state.month !== month) {
      this.state = { month, searches: 0, since: null };
      this.save();
    }
  }

  // Neispravan ili nepostojeći fajl znači nula poziva (ne ruši server).
  private load(): WebUsageSnapshot {
    const fresh: WebUsageSnapshot = { month: monthKey(this.now()), searches: 0, since: null };
    try {
      const raw = JSON.parse(readFileSync(this.path, 'utf8')) as Partial<WebUsageSnapshot>;
      if (typeof raw.month === 'string' && typeof raw.searches === 'number' && Number.isInteger(raw.searches) && raw.searches >= 0) {
        // Stari fajl nema datum početka: tada je null (prikaz koristi prvi dan mjeseca).
        const since = typeof raw.since === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.since) ? raw.since : null;
        return { month: raw.month, searches: raw.searches, since };
      }
    } catch {
      // Nema fajla ili je neispravan: počinje se od nule.
    }
    return fresh;
  }

  // Upis u tmp fajl pa preimenovanje, da prekid ne ostavi pola fajla.
  private save(): void {
    try {
      mkdirSync(dirname(this.path), { recursive: true });
      const tmp = `${this.path}.tmp`;
      writeFileSync(tmp, JSON.stringify(this.state));
      renameSync(tmp, this.path);
    } catch {
      // Brojač nikad ne smije srušiti pretragu; greška se samo ignoriše.
    }
  }
}
