// Verzija servera iz package.json (javna ruta /ping je vraća da aplikacija prepozna Arnox server).
import { readFileSync } from 'node:fs';

export const APP_VERSION: string = (JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string }).version;
