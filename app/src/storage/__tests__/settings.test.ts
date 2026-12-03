/** @jest-environment node */
import { migrateDb } from '@/db/migrations';
import { openTestDb, type TestDb } from '@/db/testing/sqljs-adapter';
import {
  clearServerUrl,
  flushSettings,
  getModel,
  getServerUrl,
  loadSettings,
  setModel,
  setServerUrl,
} from '@/storage/settings';

// Postavke se čuvaju u SQLite tabeli `settings`. Svaki test ima svježu bazu.
describe('settings (SQLite)', () => {
  let db: TestDb;

  beforeEach(async () => {
    db = await openTestDb();
    await migrateDb(db);
    await loadSettings(db);
  });

  it('zadani model je Gemma4-2b:q4 dok se ne promijeni', async () => {
    expect(getModel()).toBe('Gemma4-2b:q4');
    setModel('  qwen2.5-coder:3b ');
    expect(getModel()).toBe('qwen2.5-coder:3b');
    await flushSettings();
  });

  it('prazan naziv modela se ignoriše', () => {
    setModel('qwen2.5-coder:3b');
    setModel('   ');
    expect(getModel()).toBe('qwen2.5-coder:3b');
  });

  it('preimenovani model (qwen3.5:4b) se ignoriše i vraća se zadani', () => {
    setModel('qwen3.5:4b');
    expect(getModel()).toBe('Gemma4-2b:q4');
  });

  it('sprema ispravnu adresu u normalizovanom obliku', () => {
    expect(setServerUrl('https://moj.example.com/')).toBe(true);
    expect(getServerUrl()).toBe('https://moj.example.com');
  });

  it('ne sprema neispravnu adresu', () => {
    setServerUrl('https://ok.example.com');
    expect(setServerUrl('nije-adresa')).toBe(false);
    expect(getServerUrl()).toBe('https://ok.example.com');
  });

  it('clearServerUrl briše adresu (aplikacija tada ne šalje zahtjeve)', async () => {
    setServerUrl('https://ok.example.com');
    clearServerUrl();
    expect(getServerUrl()).toBeNull();
    await flushSettings();
    const rows = await db.getAllAsync<{ c: number }>("SELECT COUNT(*) AS c FROM settings WHERE key = 'server.url'");
    expect(rows[0].c).toBe(0);
  });

  it('postavke se perzistiraju u bazu i učitavaju ponovo', async () => {
    setServerUrl('https://trajno.example.com');
    setModel('qwen3.5:4b');
    await flushSettings();
    await loadSettings(db); // simulira ponovno otvaranje aplikacije
    expect(getServerUrl()).toBe('https://trajno.example.com');
  });
});
