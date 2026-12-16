/** @jest-environment node */
// Prozor dozvole alata: čitljivi redovi umjesto JSON-a, prijevodi za svaki alat i argument.
import bs from '../../i18n/locales/bs.json';
import { describeTool, KNOWN_TOOLS, MAIL_TOOLS } from '../tool-confirm';

const keys = bs as Record<string, unknown>;
// Lokalna vremena, da test ne zavisi od vremenske zone računara.
const at = (day: number, hour: number, minute = 0) => new Date(2027, 3, day, hour, minute).toISOString();

describe('describeTool', () => {
  it('create_event: naslov gore, datum, vrijeme i podsjetnik', () => {
    const v = describeTool('create_event', { title: 'Zubar', start: at(12, 18), end: at(12, 18, 30) }, 'en');
    expect(v.kind).toBe('calendar');
    expect(v.headline?.value).toBe('Zubar');
    expect(v.rows.map((r) => r.labelKey)).toEqual(['toolArgDate', 'toolArgTime', 'toolArgReminder']);
    expect(v.rows[0].value).toContain('12 April 2027');
    expect(v.rows[1].value).toBe('18:00 – 18:30');
    expect(v.destructive).toBe(false);
  });

  it('cjelodnevni događaj i kraj u ponoć', () => {
    const v = describeTool('create_event', { title: 'Odmor', start: at(12, 0), end: at(13, 0), allDay: true }, 'en');
    expect(v.rows[0].value).not.toContain(' – ');
    expect(v.rows[1].valueKey).toBe('sumAllDay');
  });

  it('neispravni datumi se ne skrivaju', () => {
    const v = describeTool('create_event', { title: 'x', start: 'sutra', end: 'kasnije' }, 'bs');
    expect(v.rows.map((r) => r.value)).toEqual(['sutra', 'kasnije']);
  });

  it('list_events: raspon se prikazuje, a "to" nije primalac', () => {
    const v = describeTool('list_events', { from: at(12, 0), to: at(13, 0) }, 'en');
    expect(v.headline).toBeNull();
    expect(v.rows.map((r) => r.labelKey)).toEqual(['toolArgFrom', 'toolArgTo']);
    expect(describeTool('list_events', {}, 'en').rows[0].valueKey).toBe('toolValueToday');
  });

  it('slanje e-maila: primalac, naslov i cijeli tekst', () => {
    const body = 'a'.repeat(3000);
    const v = describeTool('send_email_message', { to: 'a@example.com', subject: 'Zdravo', body }, 'bs');
    expect(v.kind).toBe('mail');
    expect(v.headline?.value).toBe('a@example.com');
    expect(v.rows.map((r) => r.value)).toEqual(['Zdravo', body]);
  });

  it('brisanje i koš su označeni, nepoznat argument ostaje vidljiv', () => {
    expect(describeTool('delete_label', { label_id: 'L1' }, 'bs').destructive).toBe(true);
    expect(describeTool('move_thread_to_trash', { thread_id: 't' }, 'bs').destructive).toBe(true);
    const v = describeTool('search_contacts', { query: 'Ana', extra: ['x', 'y'] }, 'bs');
    expect(v.rows[0]).toMatchObject({ label: 'extra', value: 'x, y' });
  });

  it('svaki alat ima preveden naziv, opis, a argumenti oznake', () => {
    expect(MAIL_TOOLS).toHaveLength(25);
    const args = {
      title: 't', query: 'q', url: 'u', calendar: 'c', minutes: 30, max_results: 3, to: 'a', subject: 's', body: 'b',
      note: 'n', name: 'n', label: 'SPAM', label_id: 'l', label_ids: ['l'], add_label_ids: ['l'],
      remove_label_ids: ['l'], message_id: 'm', thread_id: 't', draft_id: 'd', from: at(1, 1), due: at(1, 1),
      start: at(1, 1), end: at(1, 2), workingStart: '09:00', workingEnd: '17:00',
    };
    for (const name of KNOWN_TOOLS) {
      const v = describeTool(name, args, 'en');
      for (const key of [v.titleKey, v.bodyKey]) expect(keys[key]).toBeDefined();
      for (const row of [...v.rows, ...(v.headline ? [v.headline] : [])]) {
        if (row.labelKey) expect(keys[row.labelKey]).toBeDefined();
        if (row.valueKey) expect(keys[row.valueKey]).toBeDefined();
      }
    }
  });
});

describe('pregled stvarnih podataka u prozoru dozvole', () => {
  it('mail: predmet i pošiljalac umjesto id-ja', () => {
    const view = describeTool('move_message_to_trash', { message_id: 'abc' }, 'bs', { subject: 'Račun', from: 'Ana <ana@example.com>' });
    expect(view.headline).toMatchObject({ labelKey: 'toolArgSubject', value: 'Račun' });
    expect(view.rows).toEqual([expect.objectContaining({ labelKey: 'toolPrevSender', value: 'Ana <ana@example.com>' })]);
  });

  it('mail: kod prosljeđivanja primalac ostaje vidljiv', () => {
    const view = describeTool('forward_email', { message_id: 'abc', to: 'b@example.com' }, 'bs', { subject: '', from: 'ana@example.com' });
    expect(view.headline?.valueKey).toBe('toolValueNoSubject');
    expect(view.rows.map((r) => r.value)).toEqual(['ana@example.com', 'b@example.com']);
  });

  it('mail: bez pregleda ostaje id poruke', () => {
    expect(describeTool('move_message_to_trash', { message_id: 'abc' }, 'bs').rows[0]?.value).toBe('abc');
  });

  it('brisanje događaja: naslov, datum, vrijeme, kalendar i napomena o seriji; dugme je crveno', () => {
    const view = describeTool('delete_event', { event_id: 'ev-1', start: '2026-12-17T09:00:00.000Z' }, 'bs', {
      title: 'Zubar',
      start: '2026-12-17T09:00:00.000Z',
      end: '2026-12-17T10:00:00.000Z',
      allDay: false,
      calendar: 'Posao',
      recurring: true,
    });
    expect(view.destructive).toBe(true);
    expect(view.headline?.value).toBe('Zubar');
    expect(view.rows.map((r) => r.labelKey)).toEqual(['toolArgDate', 'toolArgTime', 'toolArgCalendar', 'toolArgRepeat']);
  });
});
