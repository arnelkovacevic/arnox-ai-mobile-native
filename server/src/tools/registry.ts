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

export interface Tool {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
  readOnly: boolean;
  requiresConfirmation: boolean;
  run(args: Record<string, unknown>): ToolResult | Promise<ToolResult>;
}

export const nowTool: Tool = {
  name: 'now',
  description: 'Vrati trenutni datum i vrijeme na uređaju servera.',
  parameters: { type: 'object', properties: {}, required: [] },
  readOnly: true,
  requiresConfirmation: false,
  run() {
    const now = new Date();
    return {
      ok: true,
      result: {
        iso: now.toISOString(),
        local: now.toString(),
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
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
