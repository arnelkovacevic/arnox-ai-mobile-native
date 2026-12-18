// Klijent za POST {adresa}/chat (SSE). Koristi expo/fetch jer on podržava čitanje tijela odgovora
// (streaming) na iOS, Androidu i webu. Token ide u zaglavlju Authorization, nikad u URL-u.
import { fetch as expoFetch } from 'expo/fetch';
import { SseParser } from './sse';
import { parseStatusPayload, type StatusState } from '@/chat/status-state';

export type ChatErrorCode =
  | 'no_server'
  | 'no_token'
  | 'unauthorized'
  | 'invalid_request'
  | 'too_large'
  | 'unsupported'
  | 'rate_limited'
  | 'cloud_rate_limited'
  | 'cloud_no_credit'
  | 'cloud_no_key'
  | 'cloud_bad_key'
  | 'cloud_unreachable'
  | 'cloud_model_missing'
  | 'cloud_error'
  | 'cloud_no_images'
  | 'chat_busy'
  | 'model_not_found'
  | 'ollama_unavailable'
  | 'ollama_error'
  | 'timeout'
  | 'network'
  | 'stream_broken'
  | 'tools_unsupported'
  | 'vision_unsupported'
  | 'tool_limit'
  | 'server_error';

export class ChatError extends Error {
  constructor(
    public readonly code: ChatErrorCode,
    public readonly params: Record<string, string> = {}
  ) {
    super(code);
    this.name = 'ChatError';
  }
}

export interface ChatTurn {
  role: 'system' | 'user' | 'assistant';
  content: string;
  // Slike (base64 bez prefiksa) uz poruku: samo kod direktnog slanja provajderu. Server ih čita iz priloga.
  images?: string[];
}

export interface StreamOptions {
  // API ključ korisnika za cloud model (lokalni modeli ga nemaju).
  cloudKey?: string;
  serverUrl: string;
  token: string;
  model: string;
  messages: ChatTurn[];
  // Razmišljanje modela (samo ako model to podržava). Podrazumijevano isključeno.
  think?: boolean;
  // Upis na serveru: ID-jevi razgovora i poruka (UUID). Bez ovoga server ne upisuje.
  history?: { conversationId: string; userMessageId: string; assistantMessageId: string };
  // Alati (samo ako model to podržava). enabledTools: samo ovi alati se šalju modelu.
  tools?: boolean;
  enabledTools?: string[];
  // Id-jevi priloga razgovora (samo kad je pretraga priloga uključena).
  attachments?: number[];
  // Prilozi uz korisničku poruku (veza na serveru; šalje se uvijek kad poruka ima priloge).
  attachmentIds?: number[];
  onToolCall?: (ev: ToolCallEvent) => void;
  onToolResult?: (ev: ToolResultEvent) => void;
  onConfirmRequired?: (ev: ToolCallEvent) => void;
  onSources?: (ev: SourcesEvent) => void;
  // Server je izbacio dio istorije da stane u budžet (broj izbačenih poruka).
  onContextTrimmed?: (dropped: number) => void;
  signal: AbortSignal;
  onToken: (text: string) => void;
  // Tekst razmišljanja modela (uživo, nije dio odgovora).
  onThinking?: (text: string) => void;
  // Statusna linija: samo kategorija (nikad naziv alata).
  onStatus?: (state: StatusState) => void;
  // Id posla na serveru (za Stop).
  onJob?: (id: string) => void;
}

export type StreamOutcome = 'done' | 'aborted';

export interface ToolCallEvent {
  id: string;
  name: string;
  arguments: unknown;
  // Samo kod potvrde: stvarni podaci o mailu ili događaju na koji se alat odnosi.
  preview?: ToolPreviewInfo;
}

export type ToolPreviewInfo = Record<string, string | boolean>;

// Izvori pretrage na webu (numerisani u cijelom odgovoru).
export interface SourceItem {
  n: number;
  title: string;
  url: string;
  domain: string;
}

export interface SourcesEvent {
  tool_id: string;
  items: SourceItem[];
}

export interface ToolResultEvent {
  id: string;
  name: string;
  ok: boolean;
  result?: unknown;
  error?: string;
  duration_ms: number;
}

// Metrike koje server šalje u done događaju (bez sadržaja).
export interface DoneMeta {
  model?: string;
  total_ms?: number;
  load_ms?: number | null;
  prompt_eval_ms?: number | null;
  eval_ms?: number | null;
  prompt_tokens?: number | null;
  completion_tokens?: number | null;
  done_reason?: string;
  // Provjera odgovora kad je pretraga uključena: ima li odgovor izvor ([n]) ili priznanje.
  web_check?: 'cited' | 'uncited';
}

export interface StreamResult {
  outcome: StreamOutcome;
  done?: DoneMeta;
}

function statusToCode(status: number): ChatErrorCode {
  if (status === 401) return 'unauthorized';
  if (status === 400) return 'invalid_request';
  if (status === 413) return 'too_large';
  if (status === 415) return 'unsupported';
  if (status === 429) return 'rate_limited';
  if (status === 409) return 'chat_busy';
  return 'server_error';
}

// Šalje jedan zahtjev i čita SSE tok. Vraća 'aborted' ako je korisnik zaustavio odgovor.
export async function streamChat(options: StreamOptions): Promise<StreamResult> {
  const { serverUrl, token, model, messages, signal, onToken } = options;

  let res: Response;
  try {
    res = await expoFetch(`${serverUrl}/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
        Authorization: `Bearer ${token}`,
        // Ključ korisnika za cloud model: ide samo na njegov server, koji ga ne čuva.
        ...(options.cloudKey ? { 'X-Cloud-Key': options.cloudKey } : {}),
      },
      body: JSON.stringify({
        model,
        messages,
        think: options.think === true,
        tools: options.tools === true,
        ...(options.enabledTools !== undefined ? { enabledTools: options.enabledTools } : {}),
        ...(options.attachments && options.attachments.length > 0 ? { attachments: options.attachments } : {}),
        ...(options.attachmentIds && options.attachmentIds.length > 0 ? { attachment_ids: options.attachmentIds } : {}),
        ...(options.history
          ? {
              conversation_id: options.history.conversationId,
              user_message_id: options.history.userMessageId,
              assistant_message_id: options.history.assistantMessageId,
            }
          : {}),
      }),
      signal,
    });
  } catch {
    if (signal.aborted) return { outcome: 'aborted' };
    throw new ChatError('network');
  }

  if (!res.ok) {
    let code = statusToCode(res.status);
    if (res.status === 400 || res.status === 404 || res.status === 503) {
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      if (body.error === 'tools_unsupported') code = 'tools_unsupported';
      if (body.error === 'vision_unsupported') code = 'vision_unsupported';
      if (body.error === 'model_not_found') code = 'model_not_found';
      if (body.error === 'ollama_unavailable') code = 'ollama_unavailable';
    }
    throw new ChatError(code);
  }
  if (!res.body) throw new ChatError('stream_broken');

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  const parser = new SseParser();
  let finished = false;
  // Stop: otkazivanje čitača zatvara tok odmah, bez čekanja na sljedeći red.
  const onAbort = () => {
    reader.cancel().catch(() => undefined);
  };
  signal.addEventListener('abort', onAbort, { once: true });
  // Stop je pritisnut dok je zahtjev još bio u toku: ne čitamo ništa.
  if (signal.aborted) {
    onAbort();
    return { outcome: 'aborted' };
  }

  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      const text = decoder.decode(value, { stream: true });
      for (const event of parser.push(text)) {
        if (event.event === 'thinking') {
          const payload = JSON.parse(event.data) as { text?: unknown };
          if (typeof payload.text === 'string') options.onThinking?.(payload.text);
        } else if (event.event === 'token') {
          const payload = JSON.parse(event.data) as { text?: unknown };
          if (typeof payload.text === 'string') onToken(payload.text);
        } else if (event.event === 'job') {
          const payload = JSON.parse(event.data) as { id?: unknown };
          if (typeof payload.id === 'string') options.onJob?.(payload.id);
        } else if (event.event === 'status') {
          const state = parseStatusPayload(JSON.parse(event.data));
          if (state) options.onStatus?.(state);
        } else if (event.event === 'tool_call') {
          options.onToolCall?.(JSON.parse(event.data) as ToolCallEvent);
        } else if (event.event === 'tool_result') {
          options.onToolResult?.(JSON.parse(event.data) as ToolResultEvent);
        } else if (event.event === 'context_trimmed') {
          const payload = JSON.parse(event.data) as { dropped?: unknown };
          if (typeof payload.dropped === 'number') options.onContextTrimmed?.(payload.dropped);
        } else if (event.event === 'sources') {
          options.onSources?.(JSON.parse(event.data) as SourcesEvent);
        } else if (event.event === 'confirm_required') {
          options.onConfirmRequired?.(JSON.parse(event.data) as ToolCallEvent);
        } else if (event.event === 'done') {
          finished = true;
          return { outcome: 'done', done: JSON.parse(event.data) as DoneMeta };
        } else if (event.event === 'error') {
          const payload = JSON.parse(event.data) as { code?: string; params?: Record<string, string> };
          throw new ChatError(toErrorCode(payload.code), payload.params ?? {});
        }
      }
    }
  } catch (err) {
    if (err instanceof ChatError) throw err;
    if (signal.aborted) return { outcome: 'aborted' };
    throw new ChatError('network');
  } finally {
    signal.removeEventListener('abort', onAbort);
    if (!finished) reader.cancel().catch(() => undefined);
  }

  if (signal.aborted) return { outcome: 'aborted' };
  throw new ChatError('stream_broken');
}

function toErrorCode(code: string | undefined): ChatErrorCode {
  switch (code) {
    case 'model_not_found':
    case 'ollama_unavailable':
    case 'ollama_error':
    case 'timeout':
    case 'tool_limit':
    case 'cloud_rate_limited':
    case 'cloud_no_credit':
    case 'cloud_no_key':
    case 'cloud_bad_key':
    case 'cloud_unreachable':
    case 'cloud_model_missing':
    case 'cloud_error':
    case 'cloud_no_images':
      return code;
    default:
      return 'server_error';
  }
}

// Odgovor korisnika na potvrdu alata (POST /tool/confirm). Vraća true ako je server prihvatio.
// Zaustavljanje posla na serveru. Greške se ne prikazuju (lokalni prekid svejedno radi).
export async function stopChatJob(serverUrl: string, token: string, jobId: string): Promise<void> {
  try {
    await expoFetch(`${serverUrl}/chat/stop`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ job_id: jobId }),
    });
  } catch {
    // Mreža nije dostupna: posao se zaustavi kad server dobije zahtjev ili istekne vrijeme.
  }
}

export async function respondToolConfirm(
  serverUrl: string,
  token: string,
  id: string,
  approve: boolean
): Promise<boolean> {
  try {
    const res = await expoFetch(`${serverUrl}/tool/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ id, approve }),
    });
    return res.ok;
  } catch {
    return false;
  }
}
