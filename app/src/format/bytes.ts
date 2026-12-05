// Čitljiva veličina (KB, MB, GB) za ekrane postavki. Decimalne jedinice (1 MB = 1000 KB).
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let i = 0;
  while (value >= 1000 && i < units.length - 1) {
    value /= 1000;
    i += 1;
  }
  // Decimala samo za male GB/MB vrijednosti (npr. 1.5 GB); KB i veće vrijednosti su cijeli brojevi.
  const digits = value < 10 && i >= 2 ? 1 : 0;
  const unit = units[i] === 'B' ? 'KB' : units[i];
  // Bajti se prikazuju kao KB, pa najmanje 1 KB.
  if (i === 0) return `1 ${unit}`;
  return `${value.toFixed(digits)} ${unit}`;
}
