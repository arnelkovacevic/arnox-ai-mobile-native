// Ispis statusne linije slovo-po-slovo (čista logika, testira se u Jestu).
// Tekst se ispisuje jednom po promjeni statusa; isti status ne pokreće ispis ponovo.

// Brzina ispisa: ms po slovu.
export const TYPE_MS = 35;

// Niz prikaza: prvi element je prazan tekst, zatim jedno po jedno slovo, do punog teksta.
export function typewriterSteps(text: string): string[] {
  // Array.from razdvaja po kodnim tačkama (sigurno za slova sa dijakritikom i emoji).
  const chars = Array.from(text);
  const steps: string[] = [''];
  let shown = '';
  for (const ch of chars) {
    shown += ch;
    steps.push(shown);
  }
  return steps;
}

// Prikazani tekst za korak `index`. Sa smanjenim kretanjem odmah je pun tekst.
export function typewriterText(text: string, index: number, reduceMotion: boolean): string {
  if (reduceMotion) return text;
  const steps = typewriterSteps(text);
  return steps[Math.min(Math.max(index, 0), steps.length - 1)];
}
