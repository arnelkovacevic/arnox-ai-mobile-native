// Ulazna tačka servera. Učitava .env iz radnog foldera, provjerava konfiguraciju i pokreće HTTP.
import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { createOllamaClient } from './ollama.js';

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

const app = createApp({
  config,
  ollama: createOllamaClient(),
  log: (line) => console.log(line),
});

const server = createServer(app);
server.requestTimeout = 10_000;
server.headersTimeout = 10_000;

server.listen(config.port, config.host, () => {
  console.log(`ArnoxAI-Mob server sluša na http://${config.host}:${config.port} (API v1)`);
});

function shutdown(): void {
  server.close(() => process.exit(0));
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
