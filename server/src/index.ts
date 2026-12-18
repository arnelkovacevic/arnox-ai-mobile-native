// Ulazna tačka servera. Učitava .env iz radnog foldera, provjerava konfiguraciju i pokreće HTTP.
import { createCloudClientFactory } from './cloud-clients.js';
import { createLocalImageClient } from './local-images.js';
import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { createApp } from './app.js';
import { AttachmentStore } from './attachments/store.js';
import { AccountStore } from './auth/store.js';
import { HistoryStore } from './history/store.js';
import { createSearchAttachmentTool } from './attachments/search-tool.js';
import { createAttachmentReadTools } from './attachments/read-tools.js';
import { CalendarBridge } from './calendar/bridge.js';
import { CalendarStore } from './calendar/settings.js';
import { createCalendarTools } from './calendar/tools.js';
import { ReminderStore } from './reminders/settings.js';
import { createReminderTools } from './reminders/tools.js';
import { ContactsStore } from './contacts/settings.js';
import { GmailStore } from './gmail/store.js';
import { OAuthStates } from './gmail/states.js';
import { AccessTokens } from './gmail/access.js';
import { GmailApi } from './gmail/api.js';
import { GmailToolPermissions } from './gmail/permissions.js';
import { createGmailTools } from './gmail/tools.js';
import { createContactTools } from './contacts/tools.js';
import { LocationStore } from './location/settings.js';
import { createLocationTools } from './location/tools.js';
import { defaultTools } from './tools/registry.js';
import { createWebSearchTool } from './tools/web-search.js';
import { WebBudget, WEB_RATE_PER_MINUTE } from './tools/web-limits.js';
import { RateLimiter } from './rate-limit.js';
import { ToolSettingsStore, toolAllowed } from './tools/settings.js';
import { braveSearch, duckDuckGo } from './tools/search.js';
import { realNet } from './tools/web-fetch.js';
import { FaviconService } from './favicon/favicon.js';
import { loadConfig } from './config.js';
import { WebUsage } from './tools/web-usage.js';
import { dirname, join } from 'node:path';
import { createOllamaClient } from './ollama.js';
import { createWhisperTranscriber } from './voice/transcribe.js';

if (existsSync('.env')) {
  process.loadEnvFile('.env');
}

let config;
try {
  config = loadConfig(process.env);
} catch (err) {
  // Poruke iz loadConfig ne sadrže vrijednosti tajni.
  console.error(`Konfiguracija nije ispravna: ${(err as Error).message}`);
  process.exit(1);
}

const isLoopback = config.host === '127.0.0.1' || config.host === 'localhost' || config.host === '::1';
if (!isLoopback) {
  console.warn(`UPOZORENJE: server sluša na ${config.host}, ne na loopback. Provjeri da je to namjerno.`);
}

// Alati: vrijeme, računanje i pretraga na webu (web_search: samo uz potvrdu korisnika).
// Web pretraga se pravi za svaki zahtjev (budžet odgovora), u toolsFor. Keš i ograničenje po minuti su zajednički.
const tools = [...defaultTools];
const webLimiter = new RateLimiter(WEB_RATE_PER_MINUTE);

// Prilozi: baza na disku; alat search_attachment dobija id-jeve priloga svakog zahtjeva.
const attachments = new AttachmentStore(config.attachmentsDbPath);
// Računi i sesije: baza na disku. Prijava se radi kroz /auth/login.
const accounts = new AccountStore(config.accountsDbPath);
// Poslovi koji su bili u toku pri prethodnom gašenju više ne rade (nema automatskog nastavka).
const interrupted = accounts.markInterruptedJobs(Date.now());
if (interrupted > 0) console.log(`JOBS interrupted=${interrupted}`);

// Kalendar: most prema telefonu (događaji se ne spremaju). Alati se prave po korisniku i po dozvoli iz postavki.
const calendarBridge = new CalendarBridge();
const calendarStore = new CalendarStore(accounts.database());
const reminderStore = new ReminderStore(accounts.database());
const contactStore = new ContactsStore(accounts.database());
const locationStore = new LocationStore(accounts.database());

// Postavke alata (Postavke → Alati): odobrenje za web, način korištenja, uključenost alata.
const toolSettings = new ToolSettingsStore(accounts.database());

// Brojač poziva Brave pretrage po mjesecu (data/web-usage.json, pored baze računa).
const webUsage = new WebUsage(join(dirname(config.accountsDbPath), 'web-usage.json'));

// Gmail veza (OAuth): tajne dolaze iz .env; povratak ide na localhost, pa redirect_uri mora biti tačno ovaj.
const gmailStore = new GmailStore(accounts.database());
const gmailFetch = (url: string, init?: RequestInit) => fetch(url, init);
const gmailAccess = new AccessTokens(
  gmailStore,
  process.env.GOOGLE_CLIENT_ID ?? '',
  process.env.GOOGLE_CLIENT_SECRET ?? '',
  gmailFetch,
  () => Date.now()
);
const gmailApi = new GmailApi(gmailAccess, gmailFetch);
const gmailPermissions = new GmailToolPermissions(accounts.database());
const gmailDeps = {
  store: gmailStore,
  states: new OAuthStates(),
  config: {
    clientId: process.env.GOOGLE_CLIENT_ID,
    clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    redirectUri: `http://localhost:${config.port}/oauth/google/callback`,
  },
  fetch: gmailFetch,
  now: () => Date.now(),
  log: (line: string) => console.log(line),
  api: gmailApi,
  permissions: gmailPermissions,
};

// Gmail alati: samo kad je nalog povezan. Dozvole po alatu (blocked / ask / always) su u bazi.
function gmailToolsFor(userId: number) {
  if (!gmailStore.connection(userId)) return [];
  return createGmailTools({ api: gmailApi, userId, log: (line) => console.log(line), now: () => Date.now() }, gmailPermissions.all(userId));
}

// Glas: whisper.cpp na ovom Mac-u (model i programi iz konfiguracije).
const transcriber = createWhisperTranscriber({
  whisperBin: config.voiceWhisperBin,
  converterBin: config.voiceConverterBin,
  modelPath: config.voiceModelPath,
  timeoutMs: config.voiceTimeoutMs,
});

const app = createApp({
  config,
  toolSettings,
  webUsage,
  ollama: createOllamaClient(),
  localImages: config.localImageUrl ? createLocalImageClient({ baseUrl: config.localImageUrl }) : undefined,
  // Cloud modeli: ključ donosi korisnik uz svaki zahtjev; server nema svoje.
  cloudClient: createCloudClientFactory({ openrouterBaseUrl: config.openrouterBaseUrl }),
  transcriber,
  log: (line) => console.log(line),
  tools,
  accounts,
  history: new HistoryStore(accounts.database()),
  attachments,
  favicons: new FaviconService(realNet),
  // Alati priloga rade samo nad prilozima korisnika iz sesije (provjera vlasnika u store-u).
  toolsFor: ({ attachmentIds, userId }) => {
    const s = toolSettings.get(userId);
    return [
      ...tools,
      createWebSearchTool({
        net: realNet,
        // Brave ako je ključ u .env (BRAVE_API_KEY), inače DuckDuckGo. Ključ se ne ispisuje.
        provider: config.braveApiKey ? braveSearch(config.braveApiKey, () => webUsage.record()) : duckDuckGo,
        log: (line) => console.log(line),
        budget: new WebBudget(),
        limiter: webLimiter,
        userId,
      }),
      createSearchAttachmentTool(attachments, userId, attachmentIds, (line) => console.log(line)),
      ...createAttachmentReadTools(attachments, userId, (line) => console.log(line)),
      ...calendarToolsFor(userId),
      ...remindersToolsFor(userId),
      ...contactsToolsFor(userId),
      ...locationToolsFor(userId),
      ...gmailToolsFor(userId),
    ]
      // Isključeni alati se ne nude modelu. Web pita za odobrenje samo ako je to uključeno u postavkama.
      .filter((t) => toolAllowed(t.name, s))
      .map((t) => (t.name === 'web_search' ? { ...t, requiresConfirmation: s.web_access === 'ask' } : t));
  },
  calendarBridge,
  gmail: gmailDeps,
});

// Alati kalendara za korisnika: nema ih kad je dozvola "Nikad"; "Pitaj" traži potvrdu; "Uvijek" poziva direktno.
function calendarToolsFor(userId: number) {
  const { settings, selection } = calendarStore.get(userId);
  if (settings.read_mode === 'never' && settings.write_mode === 'never') return [];
  // Isključeni kalendari se ne šalju telefonu (zadano je uključeno).
  const exclude = selection.filter((r) => !r.enabled).map((r) => ({ account_name: r.account_name, calendar_name: r.calendar_name }));
  // Kalendar za pisanje: ako nije izabran, telefon bira zadani (Gmail).
  const writeTarget =
    settings.write_account !== null && settings.write_calendar !== null
      ? { account_name: settings.write_account, calendar_name: settings.write_calendar }
      : null;
  return createCalendarTools({
    userId,
    bridge: calendarBridge,
    mode: settings.read_mode === 'never' ? undefined : settings.read_mode,
    writeMode: settings.write_mode,
    deleteMode: settings.delete_mode,
    writeTarget,
    exclude,
    log: (line) => console.log(line),
  });
}

// Konektor Podsjetnici: postavke čitanja i pisanja i lista za pisanje (zadano: lista na telefonu).
function remindersToolsFor(userId: number) {
  const settings = reminderStore.get(userId);
  if (settings.read_mode === 'never' && settings.write_mode === 'never') return [];
  return createReminderTools({
    userId,
    bridge: calendarBridge,
    mode: settings.read_mode === 'never' ? undefined : settings.read_mode,
    writeMode: settings.write_mode,
    writeTarget: settings.write_list !== null ? { list_name: settings.write_list } : null,
    log: (line) => console.log(line),
  });
}

// Konektor Kontakti: samo čitanje (pitaj ili uvijek). Nema ga kad je dozvola "Nikad".
function contactsToolsFor(userId: number) {
  const settings = contactStore.get(userId);
  if (settings.read_mode === 'never') return [];
  return createContactTools({
    userId,
    bridge: calendarBridge,
    mode: settings.read_mode,
    log: (line) => console.log(line),
  });
}

// Konektor Pozicija: samo čitanje (pitaj ili uvijek). Nema ga kad je dozvola "Nikad".
function locationToolsFor(userId: number) {
  const settings = locationStore.get(userId);
  if (settings.read_mode === 'never') return [];
  return createLocationTools({
    userId,
    bridge: calendarBridge,
    mode: settings.read_mode,
    log: (line) => console.log(line),
  });
}

const server = createServer(app);
// Vrijeme za primanje CIJELOG tijela zahtjeva. 10 s je prekidalo upload XLSX/PDF fajla od nekoliko MB
// preko mobilne veze (klijent je to prikazao kao grešku mreže). 120 s pokriva fajl od 10 MB i sporu vezu.
server.requestTimeout = 120_000;
// Zaglavlja moraju stići brzo (zaštita od sporih zahtjeva).
server.headersTimeout = 10_000;

server.listen(config.port, config.host, () => {
  console.log(`ArnoxAI-Mob server sluša na http://${config.host}:${config.port} (API v1)`);
});

// Samo za OAuth povratak na ovom Mac-u: server sluša na Tailscale adresi, pa localhost treba zaseban listener.
// Na ovom listeneru prolaze SAMO rute /oauth/google/* (sve ostalo je 404).
let oauthServer: ReturnType<typeof createServer> | null = null;
if (config.host !== '127.0.0.1') {
  const oauthOnly = createServer((req, res) => {
    const path = new URL(req.url ?? '/', 'http://localhost').pathname;
    if (path.startsWith('/oauth/google/')) return app(req, res);
    res.writeHead(404);
    res.end();
  });
  // Greška lokalnog listenera (npr. port zauzet) ne smije srušiti glavni server.
  oauthServer = oauthOnly;
  oauthOnly.on('error', (err: NodeJS.ErrnoException) => {
    console.log(`OAuth povratak nije pokrenut (${err.code ?? 'greška'}). Glavni server radi.`);
  });
  oauthOnly.listen(config.port, '127.0.0.1', () => {
    console.log(`OAuth povratak (samo ovaj Mac): http://127.0.0.1:${config.port}/oauth/google/`);
  });
}

function shutdown(): void {
  // Dugi pozivi (most telefona, SSE) drže veze otvorene: zatvaraju se odmah, inače se server ne bi ugasio.
  server.close(() => process.exit(0));
  server.closeAllConnections();
  oauthServer?.close();
  oauthServer?.closeAllConnections();
  setTimeout(() => process.exit(0), 3000).unref();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
