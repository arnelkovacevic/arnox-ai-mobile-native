// Alati iz terminala čitaju samo putanje baza: SERVER_TOKEN nije potreban.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig, loadDbPaths } from './config.js';

test('loadDbPaths radi bez SERVER_TOKEN i poštuje DB_PATH', () => {
  const paths = loadDbPaths({ DB_PATH: ' data/test.db ' });
  assert.equal(paths.accountsDbPath, 'data/test.db');
  assert.equal(paths.attachmentsDbPath, 'data/attachments.sqlite');
});

test('puna konfiguracija za HTTP server i dalje traži SERVER_TOKEN', () => {
  assert.throws(() => loadConfig({}), /SERVER_TOKEN/);
});
