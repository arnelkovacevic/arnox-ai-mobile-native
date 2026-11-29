// Parser poziva alata napisanih u TEKSTU odgovora (npr. u ```json bloku), za modele koji ne vraćaju
// tool_calls. Prepoznaje samo REGISTROVANE alate i ispravan JSON; sve što nije sigurno se ignoriše.
// Kod je nova implementacija (nije kopiran iz drugog projekta).

export interface TextCall {
  name: string;
  arguments: Record<string, unknown>;
}

const MAX_CANDIDATE_CHARS = 2000;
const MAX_CALLS = 5;

// Pronalazi uravnotežene { ... } blokove (ignoriše zagrade unutar stringova).
function balancedBlocks(text: string): string[] {
  const blocks: string[] = [];
  let depth = 0;
  let start = -1;
  let inString = false;
  let escaped = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') {
      inString = true;
      continue;
    }
    if (ch === '{') {
      if (depth === 0) start = i;
      depth++;
    } else if (ch === '}' && depth > 0) {
      depth--;
      if (depth === 0 && start !== -1) {
        blocks.push(text.slice(start, i + 1));
        start = -1;
      }
    }
  }
  return blocks;
}

// Vraća pozive alata iz teksta. knownNames: imena registrovanih alata.
export function extractTextCalls(text: string, knownNames: readonly string[]): TextCall[] {
  const calls: TextCall[] = [];
  for (const block of balancedBlocks(text)) {
    if (block.length > MAX_CANDIDATE_CHARS) continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(block);
    } catch {
      continue;
    }
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) continue;
    const obj = parsed as Record<string, unknown>;
    if (typeof obj.name !== 'string' || !knownNames.includes(obj.name)) continue;
    const args = obj.arguments ?? obj.parameters ?? {};
    if (typeof args !== 'object' || args === null || Array.isArray(args)) continue;
    calls.push({ name: obj.name, arguments: args as Record<string, unknown> });
    if (calls.length >= MAX_CALLS) break;
  }
  return calls;
}
