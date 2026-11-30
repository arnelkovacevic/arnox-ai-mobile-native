/** @jest-environment node */
import { activeToolNames, attachmentsSentToModel, buildToolRequest, SERVER_TOOL_NAME } from '@/chat/tools-state';
import { attachErrorKey, checkPickedFile, formatBytes, messageLength, unitsLabel } from '@/chat/attachments-state';

describe('dozvoljeni fajlovi', () => {
  it('PDF i CSV su dozvoljeni, a drugi tipovi nisu', () => {
    expect(checkPickedFile('application/pdf', 1000)).toEqual({ ok: true, kind: 'pdf' });
    expect(checkPickedFile('text/csv', 1000)).toEqual({ ok: true, kind: 'csv' });
    expect(checkPickedFile('text/plain', 1000)).toEqual({ ok: true, kind: 'csv' });
    expect(checkPickedFile('application/vnd.openxmlformats', 1000)).toEqual({ ok: false, reason: 'type' });
  });

  it('fajl veći od 10 MB se odbija prije slanja', () => {
    expect(checkPickedFile('application/pdf', 10 * 1024 * 1024)).toEqual({ ok: true, kind: 'pdf' });
    expect(checkPickedFile('application/pdf', 10 * 1024 * 1024 + 1)).toEqual({ ok: false, reason: 'size' });
  });
});

describe('dužina poruke', () => {
  it('brojač se prikazuje od 7000 znakova, upozorenje preko 8000 (bez skraćivanja)', () => {
    expect(messageLength('a'.repeat(6999)).showCounter).toBe(false);
    expect(messageLength('a'.repeat(7000)).showCounter).toBe(true);
    expect(messageLength('a'.repeat(8000)).tooLong).toBe(false);
    const long = messageLength('a'.repeat(8001));
    expect(long.tooLong).toBe(true);
    expect(long.chars).toBe(8001);
  });
});

describe('greške i prikaz', () => {
  it('svaka greška servera ima ključ prijevoda', () => {
    expect(attachErrorKey('no_text')).toBe('attachErrNoText');
    expect(attachErrorKey('too_many_pages')).toBe('attachErrTooManyPages');
    expect(attachErrorKey('nesto_novo')).toBe('attachErrGeneric');
  });

  it('stranice za PDF, redovi za CSV; veličina u KB ili MB', () => {
    expect(unitsLabel('pdf', 10)).toEqual({ key: 'attachUnitsPages', count: 10 });
    expect(unitsLabel('csv', 500)).toEqual({ key: 'attachUnitsRows', count: 500 });
    expect(formatBytes(9565)).toBe('9 KB');
    expect(formatBytes(25 * 1024 * 1024)).toBe('25.0 MB');
  });
});

describe('alat pretraga priloga', () => {
  it('šalje se modelu samo kad razgovor ima priloge', () => {
    expect(SERVER_TOOL_NAME.attach).toBe('search_attachment');
    expect(activeToolNames(true, true, [])).not.toContain('search_attachment');
    expect(activeToolNames(true, true, [], 'off', true)).toContain('search_attachment');
    expect(buildToolRequest(true, true, [], 'off', true).enabledTools).toContain('search_attachment');
  });

  it('isključen prekidač "Pretraga priloga": prilozi se ne šalju i model ih ne vidi', () => {
    expect(activeToolNames(true, true, ['attach'], 'off', true)).not.toContain('search_attachment');
    expect(attachmentsSentToModel(true, true, ['attach'], 2)).toBe(false);
    expect(attachmentsSentToModel(true, true, [], 2)).toBe(true);
    expect(attachmentsSentToModel(true, true, [], 0)).toBe(false);
  });

  it('isključen glavni prekidač alata: ni prilozi se ne šalju', () => {
    expect(attachmentsSentToModel(false, true, [], 1)).toBe(false);
  });
});
