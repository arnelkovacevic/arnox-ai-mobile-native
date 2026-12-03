// Helper za enkripciju tajni: round-trip, različit šifrat, pogrešan ili nevažeći ključ, izmijenjen šifrat.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { encryptSecret, decryptSecret, CredentialError } from './secret-box.js';

const ORIGINAL = process.env.CREDENTIALS_MASTER_KEY;
const KEY_A = randomBytes(32).toString('base64');
const KEY_B = randomBytes(32).toString('base64');

function withKey(value: string | undefined): void {
  if (value === undefined) delete process.env.CREDENTIALS_MASTER_KEY;
  else process.env.CREDENTIALS_MASTER_KEY = value;
}

afterEach(() => withKey(ORIGINAL));

function codeOf(fn: () => unknown): string | undefined {
  try {
    fn();
    return undefined;
  } catch (err) {
    return err instanceof CredentialError ? err.code : 'other';
  }
}

test('round-trip: šifrovanje pa dešifrovanje vraća isti tekst', () => {
  withKey(KEY_A);
  const secret = 'refresh-token-primjer-123';
  assert.equal(decryptSecret(encryptSecret(secret)), secret);
});

test('isti tekst dva puta daje različit šifrat (novi IV svaki put)', () => {
  withKey(KEY_A);
  assert.notEqual(encryptSecret('isto'), encryptSecret('isto'));
});

test('šifrat ne sadrži otvoreni tekst', () => {
  withKey(KEY_A);
  assert.ok(!encryptSecret('tajna-vrijednost-xyz').includes('tajna-vrijednost-xyz'));
});

test('pogrešan ključ pada sa credentials_decrypt_failed', () => {
  withKey(KEY_A);
  const cipher = encryptSecret('tajna');
  withKey(KEY_B);
  assert.equal(codeOf(() => decryptSecret(cipher)), 'credentials_decrypt_failed');
});

test('izmijenjen šifrat pada sa credentials_decrypt_failed', () => {
  withKey(KEY_A);
  const raw = Buffer.from(encryptSecret('tajna'), 'base64');
  raw[raw.length - 1] ^= 0x01;
  assert.equal(codeOf(() => decryptSecret(raw.toString('base64'))), 'credentials_decrypt_failed');
});

test('prekratak šifrat pada sa credentials_decrypt_failed', () => {
  withKey(KEY_A);
  assert.equal(codeOf(() => decryptSecret('AAAA')), 'credentials_decrypt_failed');
});

test('nevalidan ključ (pogrešna dužina) pada sa credentials_key_invalid', () => {
  withKey(randomBytes(16).toString('base64'));
  assert.equal(codeOf(() => encryptSecret('x')), 'credentials_key_invalid');
});

test('ključ koji nije base64 pada sa credentials_key_invalid', () => {
  withKey('ovo nije base64 !!!');
  assert.equal(codeOf(() => encryptSecret('x')), 'credentials_key_invalid');
});

test('prazan ključ pada sa credentials_key_missing', () => {
  withKey('');
  assert.equal(codeOf(() => encryptSecret('x')), 'credentials_key_missing');
});

test('nedostajući ključ pada sa credentials_key_missing', () => {
  withKey(undefined);
  assert.equal(codeOf(() => decryptSecret('AAAA')), 'credentials_key_missing');
});

test('greška ne sadrži ključ ni tekst', () => {
  withKey(KEY_A);
  const cipher = encryptSecret('tajna');
  withKey(KEY_B);
  try {
    decryptSecret(cipher);
    assert.fail('trebalo je pasti');
  } catch (err) {
    const text = String((err as Error).message) + JSON.stringify(err);
    assert.ok(!text.includes(KEY_B) && !text.includes(KEY_A) && !text.includes('tajna'));
  }
});
