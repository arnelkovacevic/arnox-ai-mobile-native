import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evaluateExpression, MAX_EXPRESSION_LENGTH } from './calc.js';

const val = (expr: string) => {
  const r = evaluateExpression(expr);
  assert.equal(r.ok, true, `${expr} treba biti ispravan`);
  return (r as { value: number }).value;
};

test('ispravni izrazi: prioritet, zagrade, unarni minus, stepen, decimale', () => {
  assert.equal(val('17 * 23'), 391);
  assert.equal(val('2 + 3 * 4'), 14);
  assert.equal(val('(1 + 2) * 3'), 9);
  assert.equal(val('-3 + 5'), 2);
  assert.equal(val('10 / 4'), 2.5);
  assert.equal(val('2^3^2'), 512); // desno asocijativno
  assert.equal(val('.5 + 1'), 1.5);
});

test('neispravni izrazi vraćaju grešku, ne bacaju', () => {
  for (const bad of ['', '   ', '1/0', 'alert(1)', 'process.exit()', 'constructor', '2 +', '(1 + 2', '1e5', '2 2', 'a+b']) {
    const r = evaluateExpression(bad);
    assert.equal(r.ok, false, `${bad} mora biti odbijeno`);
  }
});

test('predugačak izraz i ne-tekst se odbijaju', () => {
  assert.equal(evaluateExpression('1+'.repeat(MAX_EXPRESSION_LENGTH)).ok, false);
  assert.equal(evaluateExpression(123).ok, false);
});
