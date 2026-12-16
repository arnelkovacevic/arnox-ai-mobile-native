// Registar alata. Svaki alat ima ime, opis, shemu argumenata i zastavice.
// Rezultat alata je PODATAK za model, nikad naredba.
import { evaluateExpression } from './calc.js';

// Izvor koji alat vrati (npr. stranica iz pretrage). Server ga numeriše i šalje klijentu.
export interface ToolSource {
  title: string;
  url: string;
  domain: string;
}

export interface ToolResult {
  ok: boolean;
  result?: unknown;
  error?: string;
  sources?: ToolSource[];
}

// Podaci o stvari na koju se alat odnosi (mail, događaj), samo za prozor potvrde. Ne idu modelu.
// ok=false: stvar ne postoji ili se ne može pročitati, pa se potvrda i ne traži.
export type ToolPreview = { ok: true; info: Record<string, string | boolean> } | { ok: false; error: string };

export interface Tool {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
  readOnly: boolean;
  requiresConfirmation: boolean;
  run(args: Record<string, unknown>): ToolResult | Promise<ToolResult>;
  // Poziva se prije potvrde; null znači da nema dodatnih podataka.
  preview?(args: Record<string, unknown>): Promise<ToolPreview | null>;
}

export const nowTool: Tool = {
  name: 'now',
  description: 'Vrati trenutni datum i vrijeme na uređaju servera.',
  parameters: { type: 'object', properties: {}, required: [] },
  readOnly: true,
  requiresConfirmation: false,
  run() {
    const now = new Date();
    // Datum i vrijeme u zoni Europe/Rome, jasno odvojeni (model ne smije izvesti datum iz ISO zapisa).
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Rome',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      weekday: 'long',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(now);
    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
    return {
      ok: true,
      result: {
        date: `${get('year')}-${get('month')}-${get('day')}`,
        weekday: get('weekday'),
        time: `${get('hour')}:${get('minute')}`,
        timezone: 'Europe/Rome',
        iso: now.toISOString(),
      },
    };
  },
};

export const calcTool: Tool = {
  name: 'calc',
  description: 'Izračunaj aritmetički izraz (+ - * / ^ i zagrade). Koristi za svaki račun.',
  parameters: {
    type: 'object',
    properties: {
      expression: { type: 'string', description: 'Izraz, npr. "17 * 23"' },
    },
    required: ['expression'],
  },
  readOnly: true,
  requiresConfirmation: false,
  run(args) {
    if (typeof args.expression !== 'string') {
      // Model ponekad pošalje objekat umjesto teksta; greška objašnjava ispravan oblik.
      return { ok: false, error: 'Argument "expression" mora biti običan tekst, npr. {"expression":"17 * 23"}.' };
    }
    const r = evaluateExpression(args.expression);
    return r.ok ? { ok: true, result: { value: r.value } } : { ok: false, error: r.error };
  },
};

export const defaultTools: Tool[] = [nowTool, calcTool];

export function findTool(tools: Tool[], name: string): Tool | undefined {
  return tools.find((t) => t.name === name);
}
