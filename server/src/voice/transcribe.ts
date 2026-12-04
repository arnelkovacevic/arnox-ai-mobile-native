// Govor u tekst na serveru (offline): macOS afconvert pretvara snimak u WAV 16 kHz mono, whisper.cpp ga prepisuje.
// Privremeni fajlovi su u posebnom folderu i brišu se odmah, i kad prepisivanje padne. Sadržaj se ne loguje.
// Poziva se najviše jedan po jedan (Mac je spor, a dva istovremena zahtjeva bi ga usporila).
import { execFile } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const VOICE_MAX_BYTES = 8 * 1024 * 1024;

// Vrste snimka koje prihvatamo: aplikacija šalje m4a (AAC); WAV je dozvoljen za testiranje.
// afconvert čita ove formate; ostali (webm, 3gp) se ne prihvataju.
export const VOICE_MIMES = ['audio/mp4', 'audio/m4a', 'audio/x-m4a', 'audio/wav', 'audio/x-wav'] as const;

const EXTENSION: Record<string, string> = {
  'audio/mp4': 'm4a',
  'audio/m4a': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
};

export type TranscribeErrorCode = 'unavailable' | 'timeout' | 'failed';

export class TranscribeError extends Error {
  constructor(public readonly code: TranscribeErrorCode) {
    super(`Prepisivanje nije uspjelo (${code}).`);
    this.name = 'TranscribeError';
  }
}

export interface Transcriber {
  transcribe(audio: Buffer, mime: string): Promise<string>;
}

// Pokreće program i vraća standardni izlaz. Greška nosi code (ENOENT ako program ne postoji, killed kad istekne vrijeme).
export type Exec = (file: string, args: string[], timeoutMs: number) => Promise<string>;

export const execProcess: Exec = (file, args, timeoutMs) =>
  new Promise((resolve, reject) => {
    execFile(file, args, { timeout: timeoutMs, maxBuffer: 4 * 1024 * 1024, windowsHide: true }, (err, stdout) => {
      if (err) reject(err);
      else resolve(stdout);
    });
  });

// Izlaz whisper.cpp za tišinu je oznaka, a ne tekst.
export function cleanTranscript(raw: string): string {
  return raw.replace(/\[BLANK_AUDIO\]/g, ' ').replace(/\s+/g, ' ').trim();
}

interface WhisperOptions {
  whisperBin: string;
  // Pretvarač u WAV 16 kHz mono (na Mac-u: afconvert).
  converterBin: string;
  modelPath: string;
  timeoutMs: number;
  exec?: Exec;
}

export function createWhisperTranscriber(opts: WhisperOptions): Transcriber {
  const exec = opts.exec ?? execProcess;
  // Lanac: svaki poziv čeka prethodni (jedan po jedan).
  let queue: Promise<unknown> = Promise.resolve();

  async function runOne(audio: Buffer, mime: string): Promise<string> {
    const ext = EXTENSION[mime] ?? 'bin';
    const dir = await mkdtemp(join(tmpdir(), 'arnox-voice-'));
    try {
      const input = join(dir, `in.${ext}`);
      const wav = join(dir, 'in.wav');
      await writeFile(input, audio, { mode: 0o600 });
      await exec(opts.converterBin, ['-f', 'WAVE', '-d', 'LEI16@16000', '-c', '1', input, wav], opts.timeoutMs);
      const out = await exec(opts.whisperBin, ['-m', opts.modelPath, '-f', wav, '-l', 'auto', '-nt', '-np'], opts.timeoutMs);
      return cleanTranscript(out);
    } catch (err) {
      throw classify(err);
    } finally {
      await rm(dir, { recursive: true, force: true }).catch(() => undefined);
    }
  }

  return {
    transcribe(audio, mime) {
      const run = queue.then(() => runOne(audio, mime));
      queue = run.catch(() => undefined);
      return run;
    },
  };
}

// Greške programa: nema ga na sistemu, istekao je rok, ili je izlaz sa greškom.
export function classify(err: unknown): TranscribeError {
  const e = err as { code?: unknown; killed?: unknown; signal?: unknown };
  if (e.code === 'ENOENT') return new TranscribeError('unavailable');
  if (e.killed === true || e.signal === 'SIGTERM') return new TranscribeError('timeout');
  return new TranscribeError('failed');
}
