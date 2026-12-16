// Ikona modela po nazivu (bez obzira na veliko/malo slovo). Naziv dolazi sa servera tačno kako ga Ollama prijavljuje.
// gemma -> Gemma; qwen -> Qwen; nvidia/nemotron -> NVIDIA; gemini -> Gemini; claude -> Anthropic; gpt -> OpenAI; deepseek -> DeepSeek; kimi -> Kimi; mistral -> Mistral; ostali modeli nemaju ikonu.
export type ModelIconKind = 'gemma' | 'qwen' | 'nvidia' | 'gemini' | 'claude' | 'gpt' | 'deepseek' | 'kimi' | 'mistral';

export function modelIconFor(name: string): ModelIconKind | null {
  const n = name.toLowerCase();
  if (n.includes('gemma')) return 'gemma';
  if (n.includes('qwen')) return 'qwen';
  if (n.includes('nvidia') || n.includes('nemotron')) return 'nvidia';
  if (n.includes('gemini')) return 'gemini';
  if (n.includes('claude')) return 'claude';
  if (n.includes('gpt')) return 'gpt';
  if (n.includes('deepseek')) return 'deepseek';
  if (n.includes('kimi')) return 'kimi';
  if (n.includes('mistral') || n.includes('ministral')) return 'mistral';
  return null;
}
