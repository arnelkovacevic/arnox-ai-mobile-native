// Učitavanje i provjera konfiguracije servera. Tajne se nikad ne ispisuju u porukama o greškama.
import { VOICE_MAX_BYTES } from './voice/transcribe.js';
import { OPENROUTER_DEFAULT_BASE_URL, parseModelLabels, parseModelList, validateBaseUrl } from './openrouter.js';

export const API_VERSION = '1';

// Minimalna dužina tokena. Preporuka: `openssl rand -hex 32` (64 znaka).
export const MIN_TOKEN_LENGTH = 32;

// Budžet istorije poslane modelu, u procijenjenim tokenima (znakovi / 3). Dug razgovor se skraćuje
// jer generisanje na CPU-u sporo raste sa dužinom konteksta. Istorija u bazi ostaje potpuna.
export const HISTORY_TOKEN_BUDGET = 2500;

// Upload priloga: najviše 10 MB fajla (plus zaglavlja multipart zahtjeva).
export const UPLOAD_MAX_BYTES = 10 * 1024 * 1024;

export interface ServerConfig {
  host: string;
  port: number;
  token: string;
  corsOrigins: string[];
  rateLimitPerMinute: number;
  maxBodyBytes: number;
  chatMaxBodyBytes: number;
  // Batch poruka i izmjena poruke (sinkronizacija): najviše 1 MB.
  syncMaxBodyBytes: number;
  uploadMaxBodyBytes: number;
  imageMaxBodyBytes: number;
  // Glas: snimak (base64 u JSON-u) do 8 MB, putanja do whisper.cpp modela, programi i rok za prepisivanje.
  voiceMaxBodyBytes: number;
  voiceModelPath: string;
  voiceWhisperBin: string;
  voiceConverterBin: string;
  voiceTimeoutMs: number;
  // Baza priloga (SQLite). Relativno na radni folder servera; folder data/ je u .gitignore.
  attachmentsDbPath: string;
  // Baza računa i sesija (SQLite). Relativno na radni folder servera; data/ je u .gitignore.
  accountsDbPath: string;
  // Javna adresa servera za ARX kod (npr. http://203.0.113.10:8787). Samo adresa, bez tajni. null = nije postavljena.
  publicServerUrl: string | null;
  // OpenRouter (cloud modeli). Ključ je tajna i nikad se ne ispisuje. Prazan ključ = cloud modeli isključeni.
  openrouterApiKey: string;
  openrouterBaseUrl: string;
  openrouterModels: string[];
  // Imena za prikaz u aplikaciji (id -> ime), iz stavki oblika "id=Ime".
  openrouterLabels: Record<string, string>;
  // Brave Search API ključ (tajna, nikad se ne ispisuje). Prazan = pretraga ide preko DuckDuckGo-a.
  braveApiKey: string;
}

function parsePositiveInt(raw: string | undefined, fallback: number, name: string): number {
  if (raw === undefined || raw.trim() === '') return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) {
    throw new Error(`${name} mora biti pozitivan cijeli broj.`);
  }
  return n;
}

// Provjerava origin za CORS: samo http(s) bez putanje, nikad "*".
function validateOrigin(origin: string): string {
  if (origin === '*') {
    throw new Error('CORS_ORIGINS ne smije sadržavati "*". Navedi tačne origine.');
  }
  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    throw new Error(`CORS_ORIGINS sadrži neispravan origin: ${origin}`);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error(`CORS origin mora biti http(s): ${origin}`);
  }
  if (url.pathname !== '/' || url.search || url.hash) {
    throw new Error(`CORS origin ne smije imati putanju, upit ili fragment: ${origin}`);
  }
  return url.origin;
}

// Putanje baza za alate iz terminala (user:create, user:list, user:delete). Ne zahtijeva SERVER_TOKEN:
// token je potreban samo HTTP serveru, a alati iz terminala ga ne koriste.
export function loadDbPaths(env: NodeJS.ProcessEnv): { accountsDbPath: string; attachmentsDbPath: string } {
  return {
    accountsDbPath: env.DB_PATH && env.DB_PATH.trim() !== '' ? env.DB_PATH.trim() : 'data/arnox.db',
    attachmentsDbPath: env.ATTACHMENTS_DB && env.ATTACHMENTS_DB.trim() !== '' ? env.ATTACHMENTS_DB.trim() : 'data/attachments.sqlite',
  };
}

export function loadConfig(env: NodeJS.ProcessEnv): ServerConfig {
  const token = (env.SERVER_TOKEN ?? '').trim();
  if (token.length < MIN_TOKEN_LENGTH) {
    throw new Error(
      `SERVER_TOKEN mora imati najmanje ${MIN_TOKEN_LENGTH} znakova. Generiši: openssl rand -hex 32`
    );
  }

  const host = (env.HOST ?? '127.0.0.1').trim() || '127.0.0.1';

  const port = parsePositiveInt(env.PORT, 8787, 'PORT');
  if (port > 65535) throw new Error('PORT mora biti između 1 i 65535.');

  const corsOrigins = (env.CORS_ORIGINS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.length > 0)
    .map(validateOrigin);

  // Javna adresa za kod za povezivanje: samo http(s) adresa bez putanje, upita i fragmenta.
  const publicRaw = (env.PUBLIC_SERVER_URL ?? '').trim();
  let publicServerUrl: string | null = null;
  if (publicRaw) {
    let parsed: URL;
    try {
      parsed = new URL(publicRaw);
    } catch {
      throw new Error('PUBLIC_SERVER_URL nije ispravna adresa (npr. http://203.0.113.10:8787).');
    }
    if (!/^https?:$/.test(parsed.protocol) || parsed.search !== '' || parsed.hash !== '' || (parsed.pathname !== '/' && parsed.pathname !== '')) {
      throw new Error('PUBLIC_SERVER_URL mora biti http(s) adresa bez putanje, upita i fragmenta.');
    }
    publicServerUrl = `${parsed.protocol}//${parsed.host}`;
  }

  // OpenRouter: ako nema ključa, cloud modeli su isključeni (bez greške). Adresa mora biti https.
  const openrouterApiKey = (env.OPENROUTER_API_KEY ?? '').trim();
  const openrouterRaw = (env.OPENROUTER_BASE_URL ?? '').trim();
  const openrouterBaseUrl = openrouterRaw === '' ? OPENROUTER_DEFAULT_BASE_URL : validateBaseUrl(openrouterRaw);
  // Brave: ako ključ nije postavljen, pretraga ostaje na DuckDuckGo-u.
  const braveApiKey = (env.BRAVE_API_KEY ?? '').trim();

  return {
    host,
    port,
    openrouterApiKey,
    openrouterBaseUrl,
    braveApiKey,
    openrouterModels: parseModelList(env.OPENROUTER_MODELS),
    openrouterLabels: parseModelLabels(env.OPENROUTER_MODELS),
    token,
    publicServerUrl,
    corsOrigins,
    rateLimitPerMinute: parsePositiveInt(env.RATE_LIMIT_PER_MINUTE, 60, 'RATE_LIMIT_PER_MINUTE'),
    maxBodyBytes: parsePositiveInt(env.MAX_BODY_BYTES, 16384, 'MAX_BODY_BYTES'),
    chatMaxBodyBytes: parsePositiveInt(env.CHAT_MAX_BODY_BYTES, 65536, 'CHAT_MAX_BODY_BYTES'),
    syncMaxBodyBytes: parsePositiveInt(env.SYNC_MAX_BODY_BYTES, 1048576, 'SYNC_MAX_BODY_BYTES'),
    uploadMaxBodyBytes: UPLOAD_MAX_BYTES + 65536,
    // Slika kao base64 u JSON-u: 10 MB sirovih bajtova je oko 13,4 MB base64, pa se dodaje mala rezerva.
    imageMaxBodyBytes: Math.ceil((UPLOAD_MAX_BYTES * 4) / 3) + 65536,
    voiceMaxBodyBytes: Math.ceil((VOICE_MAX_BYTES * 4) / 3) + 65536,
    voiceModelPath: env.VOICE_MODEL_PATH && env.VOICE_MODEL_PATH.trim() !== '' ? env.VOICE_MODEL_PATH.trim() : 'data/whisper/ggml-small.bin',
    voiceWhisperBin: env.VOICE_WHISPER_BIN && env.VOICE_WHISPER_BIN.trim() !== '' ? env.VOICE_WHISPER_BIN.trim() : 'whisper-cli',
    voiceConverterBin: env.VOICE_CONVERTER_BIN && env.VOICE_CONVERTER_BIN.trim() !== '' ? env.VOICE_CONVERTER_BIN.trim() : 'afconvert',
    voiceTimeoutMs: parsePositiveInt(env.VOICE_TIMEOUT_MS, 120000, 'VOICE_TIMEOUT_MS'),
    accountsDbPath: env.DB_PATH && env.DB_PATH.trim() !== '' ? env.DB_PATH.trim() : 'data/arnox.db',
    attachmentsDbPath: env.ATTACHMENTS_DB && env.ATTACHMENTS_DB.trim() !== '' ? env.ATTACHMENTS_DB.trim() : 'data/attachments.sqlite',
  };
}
