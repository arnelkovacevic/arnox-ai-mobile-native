/** @jest-environment node */
import { buildHistory, errorKeyFor, HISTORY_MAX_CHARS, HISTORY_MAX_MESSAGES } from '@/chat/history';

describe('buildHistory', () => {
  it('mapira bot u assistant i preskače prazne poruke', () => {
    const out = buildHistory([
      { role: 'user', content: 'a' },
      { role: 'bot', content: '   ' },
      { role: 'bot', content: 'b' },
    ]);
    expect(out).toEqual([
      { role: 'user', content: 'a' },
      { role: 'assistant', content: 'b' },
    ]);
  });

  it('uzima najviše zadnjih poruka', () => {
    const many = Array.from({ length: HISTORY_MAX_MESSAGES + 5 }, (_, i) => ({ role: 'user' as const, content: `m${i}` }));
    const out = buildHistory(many);
    expect(out).toHaveLength(HISTORY_MAX_MESSAGES);
    expect(out.at(-1)?.content).toBe(`m${HISTORY_MAX_MESSAGES + 4}`);
  });

  it('ispod ukupnog limita znakova (najstarije se ispuštaju)', () => {
    const chunk = 'z'.repeat(8000);
    const out = buildHistory([
      { role: 'user', content: chunk },
      { role: 'bot', content: chunk },
      { role: 'user', content: chunk },
      { role: 'bot', content: chunk },
    ]);
    const total = out.reduce((s, t) => s + t.content.length, 0);
    expect(total).toBeLessThanOrEqual(HISTORY_MAX_CHARS);
    expect(out.length).toBeGreaterThan(0);
  });
});

describe('errorKeyFor', () => {
  it('mapira kodove servera na ključeve prijevoda', () => {
    expect(errorKeyFor('unauthorized')).toBe('testUnauthorized');
    expect(errorKeyFor('model_not_found')).toBe('errModelNotFound');
    expect(errorKeyFor('timeout')).toBe('testTimeout');
    expect(errorKeyFor('network')).toBe('testUnreachable');
    expect(errorKeyFor('no_server')).toBe('serverNotConfigured');
  });

  it('nepoznat kod daje opštu poruku', () => {
    expect(errorKeyFor('nešto-novo')).toBe('errorGeneric');
  });
});
