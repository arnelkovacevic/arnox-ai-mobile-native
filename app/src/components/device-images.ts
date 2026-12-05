// Slike uređaja po modelu (WebP, male). Dodaje se po jedan red za svaki novi uređaj (Mac mini, iMac, Windows PC).
// Ako model nema sliku, prikazuje se ikona iz Ionicons-a.
export const DEVICE_IMAGES = {
  macbookPro: require('@/assets/images/devices/macbook-pro.webp'),
} as const;

// Slika za identifikator modela sa servera (npr. MacBookPro15,1).
export function deviceImageFor(modelId: string): number | null {
  if (/^MacBookPro/.test(modelId)) return DEVICE_IMAGES.macbookPro;
  return null;
}
