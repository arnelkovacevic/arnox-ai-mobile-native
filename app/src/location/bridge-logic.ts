// Čista logika obrade zahtjeva "get_location" na telefonu (bez native modula, testira se u Jestu).
// Telefon poštuje postavku čitanja i sistemsku dozvolu PRIJE nego što išta vrati. Vraća se samo: koordinate,
// tačnost i trenutak očitavanja.

export type LocationReadMode = 'never' | 'ask' | 'always';

// Očitavanje sa telefona (samo polja koja tražimo).
export interface PhonePosition {
  lat: number;
  lon: number;
  accuracy: number | null;
  timestamp: number;
}

export type LocationAnswer =
  | { ok: true; location: { lat: number; lon: number; accuracy: number | null; at: string } }
  | { ok: false; error: string };

export interface LocationDeps {
  readMode(): Promise<LocationReadMode>;
  hasAccess(): Promise<boolean>;
  // null kad očitavanje ne uspije (npr. servisi lokacije su isključeni).
  getPosition(): Promise<PhonePosition | null>;
}

export async function answerGetLocation(deps: LocationDeps): Promise<LocationAnswer> {
  if ((await deps.readMode()) === 'never') return { ok: false, error: 'čitanje pozicije je isključeno' };
  if (!(await deps.hasAccess())) return { ok: false, error: 'nema dozvole za poziciju na telefonu' };
  const pos = await deps.getPosition();
  if (!pos) return { ok: false, error: 'pozicija nije dostupna (provjeri da su servisi lokacije uključeni)' };
  if (!Number.isFinite(pos.lat) || !Number.isFinite(pos.lon) || pos.lat < -90 || pos.lat > 90 || pos.lon < -180 || pos.lon > 180) {
    return { ok: false, error: 'neispravna pozicija' };
  }
  const accuracy = pos.accuracy !== null && Number.isFinite(pos.accuracy) && pos.accuracy >= 0 ? pos.accuracy : null;
  const at = new Date(pos.timestamp);
  return {
    ok: true,
    location: { lat: pos.lat, lon: pos.lon, accuracy, at: Number.isNaN(at.getTime()) ? new Date().toISOString() : at.toISOString() },
  };
}
