// Sažetak poziva alata za donji prozor: stavke po alatu, greške, sklopivi ulaz i rezultat bez sirovog JSON-a.
import { keyValues, parseJson, summarizeTool, type Tr } from '@/chat/tool-summary';
import type { ToolView } from '@/utils/interfaces';

// Prijevod za testove: vraća ključ i parametre, da se provjeri šta se traži.
const tr: Tr = (key, vars) => (vars ? `${key}:${JSON.stringify(vars)}` : key);

function tool(name: string, result: unknown, status: ToolView['status'] = 'ok', args: unknown = {}): ToolView {
  return {
    callId: `${name}-1`,
    name,
    args: JSON.stringify(args),
    result: result === null ? null : JSON.stringify(result),
    error: status === 'error' ? 'boom' : null,
    durationMs: 12,
    status,
  };
}

describe('summarizeTool', () => {
  it('kalendar: broj pronađenih događaja i stavke', () => {
    const s = summarizeTool(
      tool('list_events', { events: [{ title: 'Sastanak', start: '2026-12-02T15:00:00+01:00', end: '2026-12-02T16:00:00+01:00', allDay: false, calendar: 'Gmail' }], count: 1 }),
      tr
    );
    expect(s.title).toBe('sumFound:{"count":1}');
    expect(s.lines).toHaveLength(1);
    expect(s.lines[0].title).toBe('Sastanak');
    expect(s.lines[0].subtitle).toContain('Gmail');
  });

  it('kalendar bez događaja: "Ništa nije pronađeno"', () => {
    expect(summarizeTool(tool('list_events', { events: [], count: 0 }), tr).title).toBe('sumNone');
  });

  it('podsjetnici: naslov i rok', () => {
    const s = summarizeTool(tool('list_reminders', { reminders: [{ title: 'Pozovi majku', due: '2026-12-02T10:00:00+01:00', list: 'Podsjetnici' }] }), tr);
    expect(s.lines[0].title).toBe('Pozovi majku');
    expect(s.lines[0].subtitle).toContain('Podsjetnici');
  });

  it('web pretraga: izvori sa domenom', () => {
    const s = summarizeTool(tool('web_search', { results: [{ title: 'Inter', url: 'https://x', domain: 'x.com' }] }), tr);
    expect(s.title).toBe('sumWeb:{"count":1}');
    expect(s.lines[0]).toEqual({ title: 'Inter', subtitle: 'x.com' });
  });

  it('vrijeme i računanje', () => {
    expect(summarizeTool(tool('now', { date: '2026-12-02', time: '16:17', weekday: 'srijeda', timezone: 'Europe/Rome' }), tr).lines[0].title).toBe('2026-12-02 16:17');
    expect(summarizeTool(tool('calc', { value: 391 }), tr).title).toBe('sumResult:{"value":"391"}');
  });

  it('greška daje naslov greške i poruku, bez rezultata', () => {
    const s = summarizeTool(tool('calc', null, 'error'), tr);
    expect(s.title).toBe('sumFailed');
    expect(s.error).toBe('boom');
  });

  it('prilog: opis je tekst, a ne JSON', () => {
    const s = summarizeTool(tool('describe_attachment', { opis: 'Prilog: tabela (xlsx)' }), tr);
    expect(s.title).toBe('sumAttachment');
    expect(s.output).toEqual([{ label: '', value: 'Prilog: tabela (xlsx)' }]);
  });

  it('ulaz se pretvara u parove, datumi se formatiraju', () => {
    const s = summarizeTool(tool('list_events', { events: [], count: 0 }, 'ok', { from: '2026-12-02T00:00:00+01:00', to: '2026-12-03T00:00:00+01:00' }), tr);
    expect(s.inputs.map((i) => i.label)).toEqual(['from', 'to']);
    expect(s.inputs[0].value).not.toContain('{');
  });
});

describe('nepoznat alat: sažetak bez sirovog rezultata', () => {
  test('rezultat sa tekstom poruke ne ulazi u sažetak', () => {
    const secret = 'TAJNI-SADRZAJ-PORUKE-42';
    const s = summarizeTool(tool('gmail_search', { body: secret, items: [{ subject: 'x' }, { subject: 'y' }] }), tr);
    expect(JSON.stringify(s)).not.toContain(secret);
    expect(s.title).toBe('gmail_search');
    expect(s.output[0].value).toBe('sumItems:{"count":2}');
  });

  test('rezultat bez liste: samo "rezultat primljen"', () => {
    const secret = 'TAJNI-TEKST-77';
    const s = summarizeTool(tool('mystery_tool', { text: secret }), tr);
    expect(JSON.stringify(s)).not.toContain(secret);
    expect(s.output[0].value).toBe('sumReceived');
  });

  test('poznati alat zadržava svoj sažetak', () => {
    expect(summarizeTool(tool('list_events', { events: [], count: 0 }), tr).title).toBe('sumNone');
  });
});

describe('keyValues i parseJson', () => {
  it('preskače null, a ugnježdene objekte svodi na oznaku', () => {
    expect(keyValues({ a: 'x', b: null, c: { d: 1 } })).toEqual([
      { label: 'a', value: 'x' },
      { label: 'c', value: '…' },
    ]);
  });

  it('nevažeći JSON daje null, prazan daje null', () => {
    expect(parseJson('{nije json')).toBeNull();
    expect(parseJson(null)).toBeNull();
  });
});
