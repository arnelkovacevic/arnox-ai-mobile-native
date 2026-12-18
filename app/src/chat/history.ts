// Čista logika za istoriju poslanu serveru i poruke o greškama (testira se u Jestu).
import type { ChatTurn } from '@/api/chat';
import type { Message } from '@/utils/interfaces';

// Klijent šalje najviše 50 poruka (limit servera) i 20000 znakova. Znakovi su ispod 32000 (limit servera)
// i ispod 64 KB tijela zahtjeva, čak i za trobajtne znakove. Server dalje bira po budžetu tokena.
export const HISTORY_MAX_MESSAGES = 50;
export const HISTORY_MAX_CHARS = 20000;

export interface HistoryInfo {
  turns: ChatTurn[];
  // Broj poruka koje su izostavljene zbog limita poruka ili znakova (ne računa prazne poruke).
  dropped: number;
}

// Pretvara poruke iz baze u ture za server: najnovije, bez praznih, u granicama limita.
// Vraća i broj izostavljenih poruka, da se korisniku ne skriva skraćivanje.
export function buildHistoryInfo(messages: Message[], maxChars: number = HISTORY_MAX_CHARS): HistoryInfo {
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
  return { turns: recent, dropped: turns.length - recent.length };
}

export function buildHistory(messages: Message[], maxChars: number = HISTORY_MAX_CHARS): ChatTurn[] {
  return buildHistoryInfo(messages, maxChars).turns;
}

export type ErrorKey =
  | 'chatBusy'
  | 'testUnauthorized'
  | 'sessionExpired'
  | 'testUnreachable'
  | 'testTimeout'
  | 'errModelNotFound'
  | 'errOllamaUnavailable'
  | 'errOllamaError'
  | 'errRateLimited'
  | 'errCloudRateLimited'
  | 'errCloudNoCredit'
  | 'errCloudNoKey'
  | 'errCloudBadKey'
  | 'errCloudUnreachable'
  | 'errCloudModelMissing'
  | 'errCloudServer'
  | 'errCloudNoImages'
  | 'errImageLoad'
  | 'errCloudOff'
  | 'errTooLarge'
  | 'errInvalidRequest'
  | 'errStreamBroken'
  | 'errToolsUnsupported'
  | 'errVisionUnsupported'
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
      return 'sessionExpired';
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
    case 'cloud_rate_limited':
      return 'errCloudRateLimited';
    case 'cloud_no_credit':
      return 'errCloudNoCredit';
    case 'cloud_no_key':
      return 'errCloudNoKey';
    case 'cloud_bad_key':
      return 'errCloudBadKey';
    case 'cloud_unreachable':
      return 'errCloudUnreachable';
    case 'cloud_model_missing':
      return 'errCloudModelMissing';
    case 'cloud_error':
      return 'errCloudServer';
    case 'cloud_no_images':
      return 'errCloudNoImages';
    case 'cloud_off':
      return 'errCloudOff';
    case 'chat_busy':
      return 'chatBusy';
    case 'too_large':
      return 'errTooLarge';
    case 'invalid_request':
    case 'unsupported':
      return 'errInvalidRequest';
    case 'stream_broken':
      return 'errStreamBroken';
    case 'tools_unsupported':
      return 'errToolsUnsupported';
    case 'image_load':
      return 'errImageLoad';
    case 'vision_unsupported':
      return 'errVisionUnsupported';
    case 'tool_limit':
      return 'errToolLimit';
    default:
      return 'errorGeneric';
  }
}
