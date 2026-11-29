// Siguran evaluator aritmetike: brojevi, + - * / ^, zagrade. BEZ eval i BEZ Function.
// Parsira rekurzivnim spuštanjem; sve što nije u gramatici se odbija.

export const MAX_EXPRESSION_LENGTH = 200;

export type CalcResult = { ok: true; value: number } | { ok: false; error: string };

type Token = { type: 'num'; value: number } | { type: 'op'; value: string } | { type: 'paren'; value: '(' | ')' };

function tokenize(input: string): Token[] | null {
  const tokens: Token[] = [];
  let i = 0;
  while (i < input.length) {
    const ch = input[i];
    if (ch === ' ' || ch === '\t') {
      i++;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let j = i;
      while (j < input.length && /[0-9.]/.test(input[j])) j++;
      const text = input.slice(i, j);
      if (!/^\d+(\.\d+)?$|^\.\d+$/.test(text)) return null;
      tokens.push({ type: 'num', value: Number(text) });
      i = j;
      continue;
    }
    // ** je isto što i ^ (stepen).
    if (ch === '*' && input[i + 1] === '*') {
      tokens.push({ type: 'op', value: '^' });
      i += 2;
      continue;
    }
    if ('+-*/^'.includes(ch)) {
      tokens.push({ type: 'op', value: ch });
      i++;
      continue;
    }
    if (ch === '(' || ch === ')') {
      tokens.push({ type: 'paren', value: ch });
      i++;
      continue;
    }
    return null;
  }
  return tokens;
}

export function evaluateExpression(raw: unknown): CalcResult {
  if (typeof raw !== 'string') return { ok: false, error: 'Izraz mora biti tekst.' };
  const expr = raw.trim();
  if (expr.length === 0) return { ok: false, error: 'Izraz je prazan.' };
  if (expr.length > MAX_EXPRESSION_LENGTH) return { ok: false, error: 'Izraz je predugačak.' };

  const tokenized = tokenize(expr);
  if (!tokenized) return { ok: false, error: 'Izraz sadrži nedozvoljene znakove.' };
  const tokens: Token[] = tokenized;

  let pos = 0;
  const peek = () => tokens[pos];
  const isOp = (t: Token | undefined, v: string) => t?.type === 'op' && t.value === v;

  function parseExpr(): number {
    let left = parseTerm();
    while (isOp(peek(), '+') || isOp(peek(), '-')) {
      const op = (tokens[pos++] as { value: string }).value;
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  }

  function parseTerm(): number {
    let left = parseUnary();
    while (isOp(peek(), '*') || isOp(peek(), '/')) {
      const op = (tokens[pos++] as { value: string }).value;
      const right = parseUnary();
      if (op === '/') {
        if (right === 0) throw new CalcError('Dijeljenje nulom.');
        left = left / right;
      } else {
        left = left * right;
      }
    }
    return left;
  }

  function parseUnary(): number {
    if (isOp(peek(), '-')) {
      pos++;
      return -parseUnary();
    }
    if (isOp(peek(), '+')) {
      pos++;
      return parseUnary();
    }
    return parsePower();
  }

  function parsePower(): number {
    const base = parsePrimary();
    if (isOp(peek(), '^')) {
      pos++;
      const exp = parseUnary();
      return Math.pow(base, exp);
    }
    return base;
  }

  function parsePrimary(): number {
    const t = peek();
    if (!t) throw new CalcError('Izraz nije završen.');
    if (t.type === 'num') {
      pos++;
      return t.value;
    }
    if (t.type === 'paren' && t.value === '(') {
      pos++;
      const v = parseExpr();
      const close = peek();
      if (!close || close.type !== 'paren' || close.value !== ')') throw new CalcError('Nedostaje zatvorena zagrada.');
      pos++;
      return v;
    }
    throw new CalcError('Neispravan izraz.');
  }

  try {
    const value = parseExpr();
    if (pos !== tokens.length) return { ok: false, error: 'Neispravan izraz.' };
    if (!Number.isFinite(value)) return { ok: false, error: 'Rezultat nije konačan broj.' };
    return { ok: true, value };
  } catch (err) {
    if (err instanceof CalcError) return { ok: false, error: err.message };
    return { ok: false, error: 'Neispravan izraz.' };
  }
}

class CalcError extends Error {}
