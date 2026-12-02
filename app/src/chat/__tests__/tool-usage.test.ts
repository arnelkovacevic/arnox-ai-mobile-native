// Redovi "Korišteno: …": mapiranje alata na kategoriju, tip priloga iz rezultata, grupisanje i skraćivanje.
import { groupToolUsage, toolGroupOf, truncateDetail } from '@/chat/tool-usage';
import type { ToolView } from '@/utils/interfaces';

function tool(name: string, result: string | null = null, callId = name): ToolView {
  return { callId, name, args: '{}', result, error: null, durationMs: 5, status: 'ok' };
}

describe('toolGroupOf', () => {
  it('vrijeme, kalendar, podsjetnici i web', () => {
    expect(toolGroupOf('now', null)).toBe('time');
    expect(toolGroupOf('list_events', null)).toBe('calendar');
    expect(toolGroupOf('find_free_time', null)).toBe('calendar');
    expect(toolGroupOf('create_event', null)).toBe('calendar');
    expect(toolGroupOf('list_reminders', null)).toBe('reminders');
    expect(toolGroupOf('web_search', null)).toBe('web');
  });

  it('prilozi se razlikuju po tipu fajla iz rezultata', () => {
    expect(toolGroupOf('describe_attachment', '{"opis":"Prilog: tabela.xlsx (xlsx)"}')).toBe('excel');
    expect(toolGroupOf('read_pages', '{"opis":"Prilog: izvjestaj (pdf)"}')).toBe('pdf');
    expect(toolGroupOf('read_rows', '{"opis":"Prilog: podaci (csv)"}')).toBe('csv');
    expect(toolGroupOf('search_attachment', '{"x":1}')).toBe('file');
    expect(toolGroupOf('read_rows', null)).toBe('file');
  });

  it('nepoznat alat je "generic", a mail alat je "mail"', () => {
    expect(toolGroupOf('calc', null)).toBe('generic');
    expect(toolGroupOf('rm', null)).toBe('generic');
    expect(toolGroupOf('read_mail', null)).toBe('mail');
  });
});

describe('groupToolUsage', () => {
  it('grupiše pozive po kategoriji, redoslijedom prvog pojavljivanja', () => {
    const groups = groupToolUsage([tool('now', null, 'a'), tool('web_search', null, 'b'), tool('now', null, 'c')]);
    expect(groups.map((g) => g.group)).toEqual(['time', 'web']);
    expect(groups[0].tools.map((t) => t.callId)).toEqual(['a', 'c']);
  });

  it('bez alata nema grupa', () => {
    expect(groupToolUsage([])).toEqual([]);
  });
});

describe('truncateDetail', () => {
  it('kratak tekst ostaje, dugi se skraćuje', () => {
    expect(truncateDetail('kratko', 10)).toBe('kratko');
    expect(truncateDetail('abcdefghij', 4)).toBe('abcd…');
  });
});
