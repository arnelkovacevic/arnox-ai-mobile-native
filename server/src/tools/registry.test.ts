import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultTools, findTool } from './registry.js';
import { ConfirmRegistry } from './confirm.js';

test('registar: jedinstvena imena, opis i shema; now i calc su samo za čitanje', () => {
  const names = defaultTools.map((t) => t.name);
  assert.equal(new Set(names).size, names.length);
  for (const t of defaultTools) {
    assert.ok(t.description.length > 0);
    assert.equal(t.parameters.type, 'object');
    assert.equal(t.readOnly, true);
    assert.equal(t.requiresConfirmation, false);
  }
  assert.ok(findTool(defaultTools, 'calc'));
  assert.equal(findTool(defaultTools, 'nema'), undefined);
});

test('calc alat vraća rezultat ili grešku za neispravne argumente', () => {
  const calc = findTool(defaultTools, 'calc')!;
  assert.deepEqual(calc.run({ expression: '17 * 23' }), { ok: true, result: { value: 391 } });
  assert.equal(calc.run({ expression: 'process.exit()' }).ok, false);
  assert.equal(calc.run({}).ok, false);
});

test('now alat vraća ISO vrijeme', () => {
  const now = findTool(defaultTools, 'now')!;
  const r = now.run({});
  assert.equal(r.ok, true);
  assert.match((r.result as { iso: string }).iso, /^\d{4}-\d{2}-\d{2}T/);
});

test('potvrda: odobri rješava čekanje; odbij vraća false; nepoznat id je false', async () => {
  const reg = new ConfirmRegistry();
  const p1 = reg.wait('a1');
  assert.equal(reg.resolve('a1', true), true);
  assert.equal(await p1, true);
  const p2 = reg.wait('a2');
  assert.equal(reg.resolve('a2', false), true);
  assert.equal(await p2, false);
  assert.equal(reg.resolve('nepoznat', true), false);
});

test('potvrda bez odluke u roku se odbija (istek vremena)', async () => {
  const reg = new ConfirmRegistry();
  assert.equal(await reg.wait('t1', 20), false);
  assert.equal(reg.resolve('t1', true), false);
});
