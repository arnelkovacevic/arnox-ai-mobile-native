// Ime slike koje se šalje na server i prikazuje u Libreriji: Photo-GGGG-MM-DD_HH-mm-ss.jpg (lokalno vrijeme).
export function imageFileName(date: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  const day = `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`;
  const time = `${p(date.getHours())}-${p(date.getMinutes())}-${p(date.getSeconds())}`;
  return `Photo-${day}_${time}.jpg`;
}
