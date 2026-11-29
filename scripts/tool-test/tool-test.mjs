// Test podrške za alate (tool calling) u lokalnim Ollama modelima.
// Nije dio aplikacije. Pokretanje: node scripts/tool-test/tool-test.mjs
// Zahtijeva Node 18+ (ugrađeni fetch). Ne instalira ništa.

import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const OLLAMA_URL = 'http://127.0.0.1:11434';
const MODELS = ['qwen2.5-coder:3b', 'qwen3.5:4b'];
const RUNS = 5;
const EXPECTED = 391; // 17 * 23

// Jedan alat: calc. Samo računanje, nema vanjskih poziva.
const tools = [
  {
    type: 'function',
    function: {
      name: 'calc',
      description: 'Izračunaj matematički izraz. Koristi za svaki račun.',
      parameters: {
        type: 'object',
        properties: {
          expression: { type: 'string', description: 'Izraz, npr. "2 * 3"' },
        },
        required: ['expression'],
      },
    },
  },
];

const messages = [{ role: 'user', content: 'Koliko je 17 puta 23? Koristi alat calc.' }];

// Sigurna evaluacija: dozvoljeni su samo brojevi, razmaci i + - * / ( ).
function evalSafe(expr) {
  if (typeof expr !== 'string' || !/^[0-9+\-*/(). ]+$/.test(expr)) return null;
  try {
    const v = Function(`"use strict"; return (${expr});`)();
    return typeof v === 'number' && Number.isFinite(v) ? v : null;
  } catch {
    return null;
  }
}

async function runOnce(model) {
  const started = Date.now();
  try {
    const res = await fetch(`${OLLAMA_URL}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, messages, tools, stream: false }),
    });
    const durationMs = Date.now() - started;
    if (!res.ok) return { status: `HTTP ${res.status}`, durationMs };
    const data = await res.json();
    const calls = data.message?.tool_calls ?? [];
    if (calls.length === 0) {
      return { status: 'bez tool_calls', durationMs, toolCalled: false, argsOk: false };
    }
    const call = calls[0];
    const name = call.function?.name;
    let args = call.function?.arguments;
    if (typeof args === 'string') {
      try { args = JSON.parse(args); } catch { args = null; }
    }
    const value = evalSafe(args?.expression);
    return {
      status: 'ok',
      durationMs,
      toolCalled: name === 'calc',
      argsOk: name === 'calc' && value === EXPECTED,
      argument: args?.expression ?? null,
    };
  } catch (err) {
    return { status: `greška: ${err.code || err.message}`, durationMs: Date.now() - started };
  }
}

const results = {};
for (const model of MODELS) {
  results[model] = [];
  for (let i = 1; i <= RUNS; i++) {
    const r = await runOnce(model);
    results[model].push(r);
    console.log(`${model} #${i}: ${r.status} | calc=${r.toolCalled ?? '-'} | args=${r.argsOk ?? '-'} | ${r.durationMs} ms | ${r.argument ?? ''}`);
  }
}

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, 'results.json');
writeFileSync(out, JSON.stringify({ date: new Date().toISOString(), expected: EXPECTED, results }, null, 2));
console.log(`\nRezultati zapisani u ${out}`);
