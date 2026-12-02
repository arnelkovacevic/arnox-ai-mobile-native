// Migracija 2 na bazi sa računima: podaci iz verzije 1 (korisnici) ostaju, verzija je 2.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AccountStore } from '../auth/store.js';

test('ponovno otvaranje baze čuva korisnike i postavlja verziju 16', () => {
  const dir = mkdtempSync(join(tmpdir(), 'arnox-mig-'));
  const path = join(dir, 'arnox.db');
  try {
    const first = new AccountStore(path);
    first.createUser('stari@example.com', 'x', true);
    first.close();
    const second = new AccountStore(path);
    assert.ok(second.findUserByEmail('stari@example.com'), 'korisnik iz prije mora ostati');
    const v = Number((second.database().prepare('PRAGMA user_version').get() as { user_version: number }).user_version);
    assert.equal(v, 16);
    second.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
