// Vrijeme rada u danima i satima (npr. "3 d 4 h"). Format dolazi iz prijevoda.
export function uptimeParts(seconds: number): { d: number; h: number } {
  const total = Math.max(0, Math.floor(seconds));
  return { d: Math.floor(total / 86400), h: Math.floor((total % 86400) / 3600) };
}
