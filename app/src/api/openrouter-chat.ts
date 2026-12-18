// Direktni chat sa telefona na cloud provajdera (OpenRouter i Gemini preko Chat Completions, OpenAI preko Responses, Anthropic u svom obliku), bez servera.
// Ključ iz sigurnog spremišta telefona ide SAMO u zaglavlju zahtjeva ka tom provajderu. Alati nisu uključeni u ovom režimu (svjesna odluka).
// Koristi expo/fetch zbog čitanja tijela odgovora (streaming), kao i chat sa serverom.
import { fetch as expoFetch } from 'expo/fetch';
import { ANTHROPIC_BASE, anthropicHeaders } from './anthropic-models';
import type { ChatTurn } from './chat';
import { DEEPSEEK_BASE } from './deepseek-models';
import { GEMINI_BASE } from './gemini-models';
import { KIMI_BASE } from './kimi-models';
import { MISTRAL_BASE } from './mistral-models';
import { OPENAI_BASE } from './openai-models';
import { OPENROUTER_BASE } from './openrouter-models';

export type CloudProvider = 'openrouter' | 'gemini' | 'anthropic' | 'openai' | 'deepseek' | 'kimi' | 'mistral';

const BASE: Record<CloudProvider, string> = { openrouter: OPENROUTER_BASE, gemini: GEMINI_BASE, anthropic: ANTHROPIC_BASE, openai: OPENAI_BASE, deepseek: DEEPSEEK_BASE, kimi: KIMI_BASE, mistral: MISTRAL_BASE };
// Claude i GPT u ovu granicu računaju i razmišljanje.
const CLOUD_MAX_TOKENS = 16000;

export class OpenRouterChatError extends Error {
  constructor(
    public readonly code: 'unauthorized' | 'rate_limited' | 'no_credit' | 'model_not_found' | 'no_images' | 'network' | 'server_error' | 'stream_broken',
    public readonly status: number | null = null
  ) {
    super(code);
    this.name = 'OpenRouterChatError';
  }
}

// Provajder cloud modela po prefiksu ("openrouter:<id>", "gemini:<id>", "anthropic:<id>", "openai:<id>"), inače null (lokalni model).
export function cloudProvider(name: string): CloudProvider | null {
  if (name.startsWith('openrouter:')) return 'openrouter';
  if (name.startsWith('anthropic:')) return 'anthropic';
  if (name.startsWith('openai:')) return 'openai';
  if (name.startsWith('deepseek:')) return 'deepseek';
  if (name.startsWith('kimi:')) return 'kimi';
  if (name.startsWith('mistral:')) return 'mistral';
  return name.startsWith('gemini:') ? 'gemini' : null;
}

// Ime modela kod provajdera, ili null za lokalni model.
export function cloudUpstream(name: string): string | null {
  const provider = cloudProvider(name);
  return provider ? name.slice(provider.length + 1) : null;
}

// Sve sistemske upute u jednu na početku (Gemini tako očekuje).
function mergeSystem(messages: ChatTurn[]): ChatTurn[] {
  const system = messages.filter((m) => m.role === 'system').map((m) => m.content);
  if (system.length < 2) return messages;
  return [{ role: 'system', content: system.join('\n\n') }, ...messages.filter((m) => m.role !== 'system')];
}

// Slike su JPEG (tako ih priprema telefon) ili PNG; tip se čita iz početka base64 zapisa.
function imageMime(base64: string): 'image/jpeg' | 'image/png' {
  return base64.startsWith('iVBOR') ? 'image/png' : 'image/jpeg';
}

const dataUrl = (base64: string) => `data:${imageMime(base64)};base64,${base64}`;

// Sadržaj poruke u Chat Completions obliku. Mistral adresu slike traži kao tekst, ostali kao objekat.
function chatContent(m: ChatTurn, plainUrl: boolean): unknown {
  if (!m.images || m.images.length === 0) return m.content;
  return [
    { type: 'text', text: m.content },
    ...m.images.map((img) => ({ type: 'image_url', image_url: plainUrl ? dataUrl(img) : { url: dataUrl(img) } })),
  ];
}

// Tijelo zahtjeva u OpenAI obliku (tekst i slike, bez alata).
export function buildOpenRouterBody(model: string, messages: ChatTurn[], plainImageUrl = false): Record<string, unknown> {
  return {
    model,
    messages: messages.map((m) => ({ role: m.role, content: chatContent(m, plainImageUrl) })),
    stream: true,
  };
}

// DeepSeek je u OpenAI obliku; razmišljanje je isključeno (isto kao na serveru).
export function buildDeepSeekBody(model: string, messages: ChatTurn[]): Record<string, unknown> {
  return { ...buildOpenRouterBody(model, messages), thinking: { type: 'disabled' } };
}

// Kimi je u OpenAI obliku; K3 zadano razmišlja najjače, pa se traži niži nivo (isto kao na serveru).
export function buildKimiBody(model: string, messages: ChatTurn[]): Record<string, unknown> {
  return {
    ...buildOpenRouterBody(model, messages),
    max_completion_tokens: CLOUD_MAX_TOKENS,
    ...(model.startsWith('kimi-k3') ? { reasoning_effort: 'low' } : {}),
  };
}

// Mistral: sistemske upute u jednu na početku; Small i Medium bez razmišljanja, Large na "low".
export function buildMistralBody(model: string, messages: ChatTurn[]): Record<string, unknown> {
  const effort = /^mistral-(small|medium)/.test(model) ? 'none' : model.startsWith('mistral-large') ? 'low' : null;
  return { ...buildOpenRouterBody(model, mergeSystem(messages), true), ...(effort ? { reasoning_effort: effort } : {}) };
}

export type OpenRouterEvent = { token: string } | { done: true } | { error: string } | null;

// Jedan SSE red od OpenRoutera u događaj za aplikaciju. Ostali redovi se ignorišu.
export function parseOpenRouterLine(line: string): OpenRouterEvent {
  const trimmed = line.trim();
  if (!trimmed.startsWith('data:')) return null;
  const payload = trimmed.slice(5).trim();
  if (payload === '') return null;
  if (payload === '[DONE]') return { done: true };
  let obj: { error?: { message?: unknown }; choices?: { delta?: { content?: unknown }; finish_reason?: unknown }[] };
  try {
    obj = JSON.parse(payload) as typeof obj;
  } catch {
    return { error: 'Neispravan odgovor od OpenRoutera.' };
  }
  if (obj.error) {
    return { error: typeof obj.error.message === 'string' ? obj.error.message : 'Greška kod OpenRoutera.' };
  }
  const choice = obj.choices?.[0];
  if (typeof choice?.finish_reason === 'string') return { done: true };
  // Sadržaj je tekst ili lista dijelova (Mistral); prikazuju se samo dijelovi "text".
  const raw = choice?.delta?.content;
  const content = typeof raw === 'string' ? raw : Array.isArray(raw) ? textParts(raw) : '';
  return content === '' ? null : { token: content };
}

// Tijelo zahtjeva za Anthropic: sistemske upute idu odvojeno, prazne poruke se preskaču.
export function buildAnthropicBody(model: string, messages: ChatTurn[]): Record<string, unknown> {
  const system = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n');
  // Server-side zamjenski model kad sigurnosni filter odbije zahtjev (samo modeli koji to podržavaju).
  const fallbacks = ['claude-opus-5', 'claude-sonnet-5-5', 'claude-fable-5-1', 'claude-fable-5-2'].some((p) => model.startsWith(p));
  return {
    model,
    max_tokens: CLOUD_MAX_TOKENS,
    ...(system !== '' ? { system } : {}),
    messages: messages
      .filter((m) => m.role !== 'system' && m.content.trim() !== '')
      .map((m) => ({
        role: m.role,
        content:
          m.images && m.images.length > 0
            ? [
                ...m.images.map((data) => ({ type: 'image', source: { type: 'base64', media_type: imageMime(data), data } })),
                { type: 'text', text: m.content },
              ]
            : m.content,
      })),
    stream: true,
    ...(fallbacks ? { fallbacks: 'default' } : {}),
  };
}

// Jedan SSE red od Anthropic-a u događaj za aplikaciju. Razmišljanje i ostali redovi se ignorišu.
export function parseAnthropicLine(line: string): OpenRouterEvent {
  const trimmed = line.trim();
  if (!trimmed.startsWith('data:')) return null;
  let obj: { type?: unknown; error?: { message?: unknown }; delta?: { type?: unknown; text?: unknown; stop_reason?: unknown } };
  try {
    obj = JSON.parse(trimmed.slice(5).trim()) as typeof obj;
  } catch {
    return { error: 'Neispravan odgovor od Anthropic-a.' };
  }
  if (obj.type === 'error') return { error: typeof obj.error?.message === 'string' ? obj.error.message : 'Greška kod Anthropic-a.' };
  if (obj.type === 'message_stop') return { done: true };
  if (obj.type === 'message_delta' && obj.delta?.stop_reason === 'refusal') return { token: 'Claude je odbio da odgovori na ovaj zahtjev.' };
  if (obj.type === 'content_block_delta' && obj.delta?.type === 'text_delta' && typeof obj.delta.text === 'string' && obj.delta.text !== '') {
    return { token: obj.delta.text };
  }
  return null;
}

// Tijelo zahtjeva za OpenAI (Responses API). "store: false" = OpenAI ne čuva razgovor kao stanje.
export function buildOpenAiBody(model: string, messages: ChatTurn[]): Record<string, unknown> {
  const instructions = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n');
  return {
    model,
    ...(instructions !== '' ? { instructions } : {}),
    input: messages
      .filter((m) => m.role !== 'system' && m.content.trim() !== '')
      .map((m) => ({
        role: m.role,
        content:
          m.images && m.images.length > 0
            ? [{ type: 'input_text', text: m.content }, ...m.images.map((img) => ({ type: 'input_image', image_url: dataUrl(img), detail: 'auto' }))]
            : m.content,
      })),
    stream: true,
    store: false,
    max_output_tokens: CLOUD_MAX_TOKENS,
  };
}

// Jedan SSE red od OpenAI-ja u događaj za aplikaciju.
export function parseOpenAiLine(line: string): OpenRouterEvent {
  const trimmed = line.trim();
  if (!trimmed.startsWith('data:')) return null;
  let obj: { type?: unknown; delta?: unknown };
  try {
    obj = JSON.parse(trimmed.slice(5).trim()) as typeof obj;
  } catch {
    return { error: 'Neispravan odgovor od OpenAI-ja.' };
  }
  if (obj.type === 'error' || obj.type === 'response.failed') return { error: 'Greška kod OpenAI-ja.' };
  if (obj.type === 'response.completed' || obj.type === 'response.incomplete') return { done: true };
  if ((obj.type === 'response.output_text.delta' || obj.type === 'response.refusal.delta') && typeof obj.delta === 'string' && obj.delta !== '') {
    return { token: obj.delta };
  }
  return null;
}

function textParts(parts: unknown[]): string {
  return (parts as { type?: unknown; text?: unknown }[]).map((p) => (p.type === 'text' && typeof p.text === 'string' ? p.text : '')).join('');
}

function statusToCode(status: number): OpenRouterChatError['code'] {
  if (status === 401 || status === 403) return 'unauthorized';
  if (status === 429) return 'rate_limited';
  if (status === 402) return 'no_credit';
  if (status === 404) return 'model_not_found';
  return 'server_error';
}

// Šalje zahtjev i poziva onToken za svaki dio teksta. Resolve kad stigne kraj toka.
export async function streamOpenRouter(opts: {
  // Zadano OpenRouter.
  provider?: CloudProvider;
  apiKey: string;
  model: string;
  messages: ChatTurn[];
  signal: AbortSignal;
  onToken: (text: string) => void;
}): Promise<'done' | 'aborted'> {
  const provider = opts.provider ?? 'openrouter';
  const claude = provider === 'anthropic';
  const gpt = provider === 'openai';
  const body = claude
    ? buildAnthropicBody(opts.model, opts.messages)
    : gpt
      ? buildOpenAiBody(opts.model, opts.messages)
      : provider === 'deepseek'
        ? buildDeepSeekBody(opts.model, opts.messages)
        : provider === 'kimi'
          ? buildKimiBody(opts.model, opts.messages)
          : provider === 'mistral'
            ? buildMistralBody(opts.model, opts.messages)
            : buildOpenRouterBody(opts.model, provider === 'gemini' ? mergeSystem(opts.messages) : opts.messages);
  const auth: Record<string, string> = claude ? anthropicHeaders(opts.apiKey) : { Authorization: `Bearer ${opts.apiKey.trim()}` };
  if (body.fallbacks !== undefined) auth['anthropic-beta'] = 'server-side-fallback-2026-07-01';
  let res: Response;
  try {
    res = await expoFetch(`${BASE[provider]}/${claude ? 'messages' : gpt ? 'responses' : 'chat/completions'}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...auth },
      body: JSON.stringify(body),
      signal: opts.signal,
    });
  } catch {
    if (opts.signal.aborted) return 'aborted';
    throw new OpenRouterChatError('network');
  }
  if (!res.ok) {
    // Prazan račun: Anthropic vraća 400 sa porukom o kreditu, OpenAI 429 "insufficient_quota".
    const detail = await res.text().catch(() => '');
    const noCredit = (provider === 'kimi' && res.status === 429 && detail.includes('exceeded_current_quota')) || (claude && res.status === 400 && detail.includes('credit balance')) || (gpt && res.status === 429 && detail.includes('insufficient_quota'));
    // Google za neispravan ključ vraća 400.
    const badKey = provider === 'gemini' && res.status === 400 && detail.includes('API key');
    // Zahtjev sa slikom je odbijen: najčešće model ne prima slike.
    const noImages = !noCredit && !badKey && [400, 415, 422].includes(res.status) && opts.messages.some((m) => (m.images?.length ?? 0) > 0);
    throw new OpenRouterChatError(noCredit ? 'no_credit' : badKey ? 'unauthorized' : noImages ? 'no_images' : statusToCode(res.status), res.status);
  }
  if (!res.body) throw new OpenRouterChatError('stream_broken');

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let nl = buffer.indexOf('\n');
      while (nl >= 0) {
        const ev = (claude ? parseAnthropicLine : gpt ? parseOpenAiLine : parseOpenRouterLine)(buffer.slice(0, nl));
        buffer = buffer.slice(nl + 1);
        if (ev && 'token' in ev) opts.onToken(ev.token);
        if (ev && 'error' in ev) throw new OpenRouterChatError('server_error');
        if (ev && 'done' in ev) return 'done';
        nl = buffer.indexOf('\n');
      }
    }
    return 'done';
  } catch (err) {
    if (err instanceof OpenRouterChatError) throw err;
    if (opts.signal.aborted) return 'aborted';
    throw new OpenRouterChatError('stream_broken');
  }
}
