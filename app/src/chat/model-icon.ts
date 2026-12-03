// Ikona modela po nazivu (bez obzira na veliko/malo slovo). Naziv dolazi sa servera tačno kako ga Ollama prijavljuje.
// gemma -> Gemma; qwen -> Qwen; ostali modeli nemaju ikonu.
export type ModelIconKind = 'gemma' | 'qwen';

export function modelIconFor(name: string): ModelIconKind | null {
  const n = name.toLowerCase();
  if (n.includes('gemma')) return 'gemma';
  if (n.includes('qwen')) return 'qwen';
  return null;
}
