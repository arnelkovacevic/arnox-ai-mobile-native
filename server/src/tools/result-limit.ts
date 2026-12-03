// Ograničenje rezultata alata prije slanja modelu. Model dobija najviše nekoliko stavki i kratke tekstove,
// da rezultat ne zauzme cijeli kontekst. Oblik rezultata ostaje isti, osim kad prelazi limit.

// Najviše stavki u jednoj listi rezultata.
export const RESULT_MAX_ITEMS = 10;
// Najviše znakova u jednom tekstualnom polju.
export const RESULT_MAX_TEXT_CHARS = 500;
// Najviše znakova ukupno (serijalizovani JSON rezultata).
export const RESULT_MAX_TOTAL_CHARS = 4000;

interface Walk {
  omitted: number;
  truncated: boolean;
}

// Rekurzivno skraćuje liste i tekstove na zadate limite. Broji izostavljene stavke.
function walk(value: unknown, textMax: number, state: Walk): unknown {
  if (typeof value === 'string') {
    if (value.length <= textMax) return value;
    state.truncated = true;
    return value.slice(0, textMax);
  }
  if (Array.isArray(value)) {
    const kept = value.slice(0, RESULT_MAX_ITEMS);
    if (value.length > RESULT_MAX_ITEMS) {
      state.omitted += value.length - RESULT_MAX_ITEMS;
      state.truncated = true;
    }
    return kept.map((item) => walk(item, textMax, state));
  }
  if (typeof value === 'object' && value !== null) {
    const out: Record<string, unknown> = {};
    for (const [key, v] of Object.entries(value)) out[key] = walk(v, textMax, state);
    return out;
  }
  return value;
}

// Gotov oblik rezultata za dati limit teksta: dodaje oznake ako je išta skraćeno.
function finalize(value: unknown, textMax: number): unknown {
  const state: Walk = { omitted: 0, truncated: false };
  const limited = walk(value, textMax, state);
  if (!state.truncated) return limited;
  if (typeof limited === 'object' && limited !== null && !Array.isArray(limited)) {
    return { ...(limited as Record<string, unknown>), truncated: true, omitted_items: state.omitted };
  }
  return { truncated: true, omitted_items: state.omitted, value: limited };
}

// Vraća rezultat spreman za model. Veličina se mjeri na konačnom obliku (sa oznakama).
export function limitToolResult(value: unknown): unknown {
  let textMax = RESULT_MAX_TEXT_CHARS;
  let out = finalize(value, textMax);
  // Ako je i dalje preveliko, tekstovi se dodatno skraćuju dok ne stanu.
  while (JSON.stringify(out).length > RESULT_MAX_TOTAL_CHARS && textMax > 20) {
    textMax = Math.floor(textMax / 2);
    out = finalize(value, textMax);
  }
  // Rezerva: ni sa najkraćim tekstovima nije stalo (npr. ogromna lista ključeva).
  if (JSON.stringify(out).length > RESULT_MAX_TOTAL_CHARS) {
    const preview = JSON.stringify(out).slice(0, RESULT_MAX_TOTAL_CHARS - 200);
    return { truncated: true, preview };
  }
  return out;
}
