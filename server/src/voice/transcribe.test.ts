// Prepisivanje glasa: afconvert pa whisper.cpp, čišćenje izlaza, greške, privremeni fajlovi i red čekanja.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { dirname } from 'node:path';
import { cleanTranscript, createWhisperTranscriber, TranscribeError, type Exec } from './transcribe.js';

interface Call {
  file: string;
  args: string[];
  inputExisted: boolean;
  dir: string | null;
}

// Lažni programi: afconvert uspijeva, whisper vraća zadati tekst. Bilježi redoslijed i da li ulazni fajl postoji.
function fakeExec(whisperOut: string, calls: Call[], failWith?: { file: string; err: unknown }): Exec {
  return async (file, args) => {
    // afconvert: ulaz je predposljednji argument; whisper: ulaz je iza -f.
    const input = file === 'afconvert' ? args[args.length - 2] : (args[args.indexOf('-f') + 1] ?? null);
    calls.push({ file, args, inputExisted: input !== null && existsSync(input), dir: input ? dirname(input) : null });
    if (failWith && file === failWith.file) throw failWith.err;
    if (file === 'afconvert') return '';
    return whisperOut;
  };
}

const AUDIO = Buffer.from('SNIMAK-TEST');

test('cleanTranscript izbacuje oznaku tišine i višestruke razmake', () => {
  assert.equal(cleanTranscript('  [BLANK_AUDIO]\n Zdravo   svijete \n'), 'Zdravo svijete');
  assert.equal(cleanTranscript('[BLANK_AUDIO]'), '');
});

test('afconvert pretvara u WAV 16 kHz mono, whisper dobija model i jezik auto', async () => {
  const calls: Call[] = [];
  const t = createWhisperTranscriber({ whisperBin: 'whisper-cli', converterBin: 'afconvert', modelPath: 'data/whisper/m.bin', timeoutMs: 5000, exec: fakeExec('Kako si?', calls) });
  const text = await t.transcribe(AUDIO, 'audio/mp4');
  assert.equal(text, 'Kako si?');
  assert.equal(calls.length, 2);
  const [ff, wh] = calls;
  assert.equal(ff.file, 'afconvert');
  assert.ok(ff.args.includes('LEI16@16000') && ff.args.includes('WAVE'));
  assert.equal(ff.inputExisted, true, 'ulazni fajl mora postojati kad afconvert krene');
  assert.equal(wh.file, 'whisper-cli');
  assert.deepEqual(wh.args.slice(0, 2), ['-m', 'data/whisper/m.bin']);
  assert.ok(wh.args.includes('auto'));
});

test('privremeni folder se briše i kad prepisivanje uspije i kad padne', async () => {
  const calls: Call[] = [];
  const ok = createWhisperTranscriber({ whisperBin: 'w', converterBin: 'afconvert', modelPath: 'm', timeoutMs: 5000, exec: fakeExec('x', calls) });
  await ok.transcribe(AUDIO, 'audio/mp4');
  assert.ok(calls[0].dir && !existsSync(calls[0].dir), 'folder mora biti obrisan nakon uspjeha');

  const calls2: Call[] = [];
  const bad = createWhisperTranscriber({
    whisperBin: 'w',
    converterBin: 'afconvert',
    modelPath: 'm',
    timeoutMs: 5000,
    exec: fakeExec('', calls2, { file: 'w', err: Object.assign(new Error('x'), { code: 1 }) }),
  });
  await assert.rejects(bad.transcribe(AUDIO, 'audio/mp4'), TranscribeError);
  assert.ok(calls2[0].dir && !existsSync(calls2[0].dir), 'folder mora biti obrisan i kad padne');
});

test('greške se razvrstavaju: nema programa, istekao rok, ostalo', async () => {
  const missing = createWhisperTranscriber({ whisperBin: 'w', converterBin: 'afconvert', modelPath: 'm', timeoutMs: 5000, exec: fakeExec('', [], { file: 'w', err: Object.assign(new Error('x'), { code: 'ENOENT' }) }) });
  await assert.rejects(missing.transcribe(AUDIO, 'audio/mp4'), (e: unknown) => e instanceof TranscribeError && e.code === 'unavailable');

  const slow = createWhisperTranscriber({ whisperBin: 'w', converterBin: 'afconvert', modelPath: 'm', timeoutMs: 5000, exec: fakeExec('', [], { file: 'w', err: Object.assign(new Error('x'), { killed: true, signal: 'SIGTERM' }) }) });
  await assert.rejects(slow.transcribe(AUDIO, 'audio/mp4'), (e: unknown) => e instanceof TranscribeError && e.code === 'timeout');

  const failed = createWhisperTranscriber({ whisperBin: 'w', converterBin: 'afconvert', modelPath: 'm', timeoutMs: 5000, exec: fakeExec('', [], { file: 'afconvert', err: Object.assign(new Error('x'), { code: 1 }) }) });
  await assert.rejects(failed.transcribe(AUDIO, 'audio/mp4'), (e: unknown) => e instanceof TranscribeError && e.code === 'failed');
});

test('pozivi se izvršavaju jedan po jedan (nema preplitanja)', async () => {
  const order: string[] = [];
  const slowExec: Exec = async (file) => {
    order.push(`start:${file}`);
    await new Promise((r) => setTimeout(r, 10));
    order.push(`end:${file}`);
    return file === 'afconvert' ? '' : 'tekst';
  };
  const t = createWhisperTranscriber({ whisperBin: 'w', converterBin: 'afconvert', modelPath: 'm', timeoutMs: 5000, exec: slowExec });
  await Promise.all([t.transcribe(AUDIO, 'audio/mp4'), t.transcribe(AUDIO, 'audio/mp4')]);
  assert.deepEqual(order, ['start:afconvert', 'end:afconvert', 'start:w', 'end:w', 'start:afconvert', 'end:afconvert', 'start:w', 'end:w']);
});
