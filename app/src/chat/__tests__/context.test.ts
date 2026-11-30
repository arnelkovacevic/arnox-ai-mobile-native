/** @jest-environment node */
import { buildHistoryInfo, HISTORY_MAX_MESSAGES } from '@/chat/history';
import { buildRequestInfo, type PlainMessage } from '@/chat/plan';
import { CONTEXT_BUDGET_TOKENS, estimateTurnTokens, keptHistoryTokens } from '@/chat/context';
import type { Message } from '@/utils/interfaces';

const msg = (role: 'user' | 'bot', i: number, size = 100): Message => ({ role, content: `${role}${i} ` + 'x'.repeat(size) });

describe('klijent: broj izostavljenih poruka se prijavljuje', () => {
  it('više od 50 poruka: 50 ide, ostatak se prijavljuje kao izostavljen', () => {
    const list = Array.from({ length: 60 }, (_, i) => msg(i % 2 ? 'bot' : 'user', i, 10));
    const info = buildHistoryInfo(list);
    expect(info.turns.length).toBe(HISTORY_MAX_MESSAGES);
    expect(info.dropped).toBe(10);
  });

  it('kratak razgovor: ništa nije izostavljeno', () => {
    const info = buildHistoryInfo([msg('user', 1), msg('bot', 2)]);
    expect(info.dropped).toBe(0);
  });

  it('zahtjev sa sistemskim promptom prijavljuje izostavljene poruke', () => {
    const list: PlainMessage[] = Array.from({ length: 60 }, (_, i) => ({ role: i % 2 ? 'bot' : 'user', content: `p${i}` }));
    const req = buildRequestInfo('Budi kratak.', list);
    expect(req.messages[0]).toEqual({ role: 'system', content: 'Budi kratak.' });
    expect(req.dropped).toBe(10);
  });

  it('ulazne poruke se ne mijenjaju (istorija u bazi ostaje ista)', () => {
    const list = Array.from({ length: 60 }, (_, i) => msg(i % 2 ? 'bot' : 'user', i, 10));
    const copy = JSON.stringify(list);
    buildHistoryInfo(list);
    expect(JSON.stringify(list)).toBe(copy);
    expect(list.length).toBe(60);
  });
});

describe('indikator konteksta (isto pravilo kao server)', () => {
  it('budžet je 2500 tokena (znakovi / 3)', () => {
    expect(CONTEXT_BUDGET_TOKENS).toBe(2500);
    expect(estimateTurnTokens('abc')).toBe(1);
    expect(estimateTurnTokens('abcd')).toBe(2);
  });

  it('dugačka istorija ne prelazi budžet, a zadnja korisnička poruka se uvijek računa', () => {
    const turns = Array.from({ length: 40 }, (_, i) => ({ role: (i % 2 ? 'assistant' : 'user') as 'user' | 'assistant', content: 'x'.repeat(300) }));
    const used = keptHistoryTokens(turns);
    expect(used).toBeLessThanOrEqual(CONTEXT_BUDGET_TOKENS);
    expect(used).toBeGreaterThan(0);
  });

  it('samo zadnja korisnička poruka veća od budžeta: računa se ona', () => {
    const turns = [{ role: 'user' as const, content: 'y'.repeat(30000) }];
    expect(keptHistoryTokens(turns)).toBe(10000);
  });
});
