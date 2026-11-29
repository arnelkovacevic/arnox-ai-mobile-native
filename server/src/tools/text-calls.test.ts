import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractTextCalls } from './text-calls.js';
import { evaluateExpression } from './calc.js';

const names = ['now', 'calc'];

test('parser: JSON u ```json bloku za registrovan alat', () => {
  const text = 'Evo:\n```json\n{"name": "calc", "arguments": {"expression": "17 * 23"}}\n```';
  assert.deepEqual(extractTextCalls(text, names), [{ name: 'calc', arguments: { expression: '17 * 23' } }]);
});

test('parser: "parameters" umjesto "arguments" i poziv u rečenici', () => {
  const text = 'Pozivam {"name":"now","parameters":{}} sada.';
  assert.deepEqual(extractTextCalls(text, names), [{ name: 'now', arguments: {} }]);
});

test('parser: nepoznat alat se NE izvršava (nije u listi)', () => {
  assert.deepEqual(extractTextCalls('{"name":"rm","arguments":{"path":"/"}}', names), []);
});

test('parser: loš JSON, nizovi i argumenti koji nisu objekat se ignorišu', () => {
  assert.deepEqual(extractTextCalls('{"name": "calc", "arguments": ', names), []);
  // Poziv bez argumenata je ispravan oblik; alat će vratiti grešku argumenata modelu.
  assert.deepEqual(extractTextCalls('[{"name":"calc"}]', names), [{ name: 'calc', arguments: {} }]);
  assert.deepEqual(extractTextCalls('{"name":"calc","arguments":"17*23"}', names), []);
});

test('parser: zagrade unutar stringa ne kvare skeniranje', () => {
  const text = '{"name":"calc","arguments":{"expression":"(2+3)*4"}}';
  assert.deepEqual(extractTextCalls(text, names), [{ name: 'calc', arguments: { expression: '(2+3)*4' } }]);
});

test('calc: ** radi kao ^ i ostali izrazi rade', () => {
  assert.deepEqual(evaluateExpression('2**3'), { ok: true, value: 8 });
  assert.deepEqual(evaluateExpression('2^3'), { ok: true, value: 8 });
  assert.deepEqual(evaluateExpression('17 * 23'), { ok: true, value: 391 });
});
