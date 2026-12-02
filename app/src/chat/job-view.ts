// Prikaz posla odgovora u razgovoru (čista logika, testira se u Jestu, bez mreže).
// Posao je na serveru: može da radi, čeka u redu ili da se završi na jedan od načina. Ovdje se odlučuje šta
// aplikacija prikazuje za svaki status.

export type JobStatusName = 'queued' | 'running' | 'complete' | 'stopped' | 'interrupted' | 'timeout' | 'error';

// Status poruke (za obavještenje ispod odgovora). Istek vremena ostaje "timeout", prekid pri restartu je "error".
export function mapJobStatusToMessage(status: string): string {
  if (status === 'timeout') return 'timeout';
  if (status === 'interrupted') return 'error';
  return status;
}

// Obavještenje ispod poruke: samo za istek vremena i greške (ne i za ručni Stop).
export type MessageNotice = 'timeout' | 'error' | null;

export function noticeForMessageStatus(status: string | null | undefined): MessageNotice {
  const mapped = mapJobStatusToMessage(status ?? '');
  if (mapped === 'timeout') return 'timeout';
  if (mapped === 'error') return 'error';
  return null;
}

export interface JobView {
  // Posao još radi (ili čeka): aplikacija prati odgovor i prikazuje statusnu liniju.
  live: boolean;
  // Šta piše u statusnoj liniji dok je posao živ (null ako nije živ).
  statusLine: 'queued' | 'thinking' | null;
  // Obavještenje ispod odgovora.
  notice: MessageNotice;
  // Da li se nudi dugme "Pokušaj ponovo".
  canRetry: boolean;
}

// Šta prikazati za posljednji posao razgovora (null = nema posla).
export function resolveConversationJobView(job: { status: string } | null): JobView {
  const none: JobView = { live: false, statusLine: null, notice: null, canRetry: false };
  if (!job) return none;
  switch (job.status as JobStatusName) {
    case 'running':
      return { live: true, statusLine: 'thinking', notice: null, canRetry: false };
    case 'queued':
      return { live: true, statusLine: 'queued', notice: null, canRetry: false };
    case 'timeout':
      return { ...none, notice: 'timeout', canRetry: true };
    case 'interrupted':
    case 'error':
      return { ...none, notice: 'error', canRetry: true };
    default:
      // complete i stopped: odgovor je sačuvan, bez obavještenja.
      return none;
  }
}
