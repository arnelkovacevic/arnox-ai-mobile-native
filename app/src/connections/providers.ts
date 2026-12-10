// Provajderi (veze) za ekran "Veze". Samo OpenRouter je aktivan; ostali se prikazuju kao "uskoro"
// dok ne dobiju implementaciju. Novi cloud provajder se dodaje ovdje (id, naziv, grupa, aktivnost).
export type ProviderGroup = 'cloud' | 'local' | 'more';

export interface Provider {
  id: string;
  name: string;
  group: ProviderGroup;
  // Ikona: ključ u components/provider-icon.tsx (SVG kad se doda, inače glif).
  icon: string;
  // Samo aktivni provajderi se mogu dodati i koristiti.
  active: boolean;
  // Ollama je lokalna veza koja je uvijek dodata (ne može se dodati/ukloniti ovdje).
  alwaysAdded?: boolean;
}

export const PROVIDERS: Provider[] = [
  { id: 'chatgpt', name: 'ChatGPT / Codex subscription', group: 'cloud', icon: 'openai', active: false },
  { id: 'openai', name: 'OpenAI', group: 'cloud', icon: 'openai', active: false },
  { id: 'anthropic', name: 'Anthropic', group: 'cloud', icon: 'anthropic', active: false },
  { id: 'gemini', name: 'Google Gemini', group: 'cloud', icon: 'gemini', active: false },
  { id: 'openrouter', name: 'OpenRouter', group: 'cloud', icon: 'openrouter', active: true },
  { id: 'deepseek', name: 'DeepSeek', group: 'cloud', icon: 'deepseek', active: false },
  { id: 'custom', name: 'Custom', group: 'cloud', icon: 'custom', active: false },
  { id: 'llamacpp', name: 'llama.cpp', group: 'local', icon: 'llamacpp', active: false },
  { id: 'vllm', name: 'vLLM', group: 'local', icon: 'vllm', active: false },
  { id: 'sglang', name: 'SGLang', group: 'local', icon: 'sglang', active: false },
  { id: 'ollama', name: 'Ollama', group: 'local', icon: 'ollama', active: true, alwaysAdded: true },
  { id: 'zai', name: 'Z.ai', group: 'more', icon: 'zai', active: false },
  { id: 'kimi', name: 'Kimi', group: 'more', icon: 'kimi', active: false },
  { id: 'mistral', name: 'Mistral AI', group: 'more', icon: 'mistral', active: false },
  { id: 'minimax', name: 'MiniMax', group: 'more', icon: 'minimax', active: false },
];

// Pretraga po nazivu (bez razlike u velikim slovima). Prazan upit vraća sve.
export function filterProviders(list: Provider[], query: string): Provider[] {
  const q = query.trim().toLowerCase();
  if (q === '') return list;
  return list.filter((p) => p.name.toLowerCase().includes(q));
}

export function providersInGroup(list: Provider[], group: ProviderGroup): Provider[] {
  return list.filter((p) => p.group === group);
}
