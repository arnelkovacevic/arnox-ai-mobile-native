// Čista logika za istoriju poslanu serveru i poruke o greškama (testira se u Jestu).
import type { ChatTurn } from '@/api/chat';
import type { Message } from '@/utils/interfaces';

export const HISTORY_MAX_MESSAGES = 20;
// Mora biti ispod limita servera (32000 znakova ukupno).
export const HISTORY_MAX_CHARS = 30000;

// Pretvara poruke iz baze u ture za server: najnovije, bez praznih, u granicama limita.
export function buildHistory(messages: Message[], maxChars: number = HISTORY_MAX_CHARS): ChatTurn[] {
  const turns: ChatTurn[] = messages
    .filter((m) => m.content.trim().length > 0)
    .map((m) => ({ role: m.role === 'bot' ? 'assistant' : 'user', content: m.content }) as ChatTurn);

  let recent = turns.slice(-HISTORY_MAX_MESSAGES);
  let total = recent.reduce((sum, t) => sum + t.content.length, 0);
  while (recent.length > 1 && total > maxChars) {
    total -= recent[0].content.length;
    recent = recent.slice(1);
  }
  // Pojedinačna poruka može biti duža od limita (teoretski): tada se skraćuje s kraja.
  if (recent.length === 1 && recent[0].content.length > maxChars) {
    recent = [{ ...recent[0], content: recent[0].content.slice(0, maxChars) }];
  }
  return recent;
}

export type ErrorKey =
  | 'testUnauthorized'
  | 'testUnreachable'
  | 'testTimeout'
  | 'errModelNotFound'
  | 'errOllamaUnavailable'
  | 'errOllamaError'
  | 'errRateLimited'
  | 'errTooLarge'
  | 'errInvalidRequest'
  | 'errStreamBroken'
  | 'errToolsUnsupported'
  | 'errToolLimit'
  | 'serverNotConfigured'
  | 'testNoToken'
  | 'errorGeneric';

// Mapira kod greške na ključ prijevoda.
export function errorKeyFor(code: string): ErrorKey {
  switch (code) {
    case 'no_server':
      return 'serverNotConfigured';
    case 'no_token':
      return 'testNoToken';
    case 'unauthorized':
      return 'testUnauthorized';
    case 'network':
      return 'testUnreachable';
    case 'timeout':
      return 'testTimeout';
    case 'model_not_found':
      return 'errModelNotFound';
    case 'ollama_unavailable':
      return 'errOllamaUnavailable';
    case 'ollama_error':
      return 'errOllamaError';
    case 'rate_limited':
      return 'errRateLimited';
    case 'too_large':
      return 'errTooLarge';
    case 'invalid_request':
    case 'unsupported':
      return 'errInvalidRequest';
    case 'stream_broken':
      return 'errStreamBroken';
    case 'tools_unsupported':
      return 'errToolsUnsupported';
    case 'tool_limit':
      return 'errToolLimit';
    default:
      return 'errorGeneric';
  }
}
