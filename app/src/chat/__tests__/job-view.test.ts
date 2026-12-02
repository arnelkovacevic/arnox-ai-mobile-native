// Prikaz posla u razgovoru: mapiranje statusa i šta se prikazuje za svaki status.
import { mapJobStatusToMessage, noticeForMessageStatus, resolveConversationJobView } from '@/chat/job-view';

describe('mapJobStatusToMessage', () => {
  it('timeout ostaje timeout, interrupted postaje error, ostalo nepromijenjeno', () => {
    expect(mapJobStatusToMessage('timeout')).toBe('timeout');
    expect(mapJobStatusToMessage('interrupted')).toBe('error');
    expect(mapJobStatusToMessage('complete')).toBe('complete');
    expect(mapJobStatusToMessage('stopped')).toBe('stopped');
    expect(mapJobStatusToMessage('error')).toBe('error');
  });
});

describe('noticeForMessageStatus', () => {
  it('obavještenje samo za istek vremena i greške', () => {
    expect(noticeForMessageStatus('timeout')).toBe('timeout');
    expect(noticeForMessageStatus('error')).toBe('error');
    expect(noticeForMessageStatus('interrupted')).toBe('error');
    expect(noticeForMessageStatus('complete')).toBeNull();
    expect(noticeForMessageStatus('stopped')).toBeNull();
    expect(noticeForMessageStatus(undefined)).toBeNull();
  });
});

describe('resolveConversationJobView', () => {
  it('bez posla: ništa', () => {
    expect(resolveConversationJobView(null)).toEqual({ live: false, statusLine: null, notice: null, canRetry: false });
  });

  it('running: živ posao, statusna linija razmišljanja', () => {
    expect(resolveConversationJobView({ status: 'running' })).toEqual({ live: true, statusLine: 'thinking', notice: null, canRetry: false });
  });

  it('queued: čeka u redu', () => {
    expect(resolveConversationJobView({ status: 'queued' })).toEqual({ live: true, statusLine: 'queued', notice: null, canRetry: false });
  });

  it('complete i stopped: sačuvan odgovor bez obavještenja', () => {
    for (const status of ['complete', 'stopped']) {
      expect(resolveConversationJobView({ status })).toEqual({ live: false, statusLine: null, notice: null, canRetry: false });
    }
  });

  it('timeout: obavještenje o isteku i pokušaj ponovo', () => {
    expect(resolveConversationJobView({ status: 'timeout' })).toEqual({ live: false, statusLine: null, notice: 'timeout', canRetry: true });
  });

  it('interrupted i error: obavještenje o grešci i pokušaj ponovo', () => {
    expect(resolveConversationJobView({ status: 'interrupted' })).toEqual({ live: false, statusLine: null, notice: 'error', canRetry: true });
    expect(resolveConversationJobView({ status: 'error' })).toEqual({ live: false, statusLine: null, notice: 'error', canRetry: true });
  });
});
