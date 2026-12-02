// Tabela poslova: pri pokretanju servera poslovi u toku ili u redu postaju "interrupted"; završeni se ne diraju.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AccountStore } from '../auth/store.js';

test('pokretanje: running i queued postaju interrupted, završeni ostaju', () => {
  const store = new AccountStore(':memory:');
  const userId = store.createUser('jobs@example.com', 'x', false);
  store.insertJob('11111111-1111-4111-8111-111111111111', userId, null, 'queued', 1);
  store.insertJob('22222222-2222-4222-8222-222222222222', userId, null, 'queued', 1);
  store.updateJobStatus('22222222-2222-4222-8222-222222222222', 'running', 2);
  store.insertJob('33333333-3333-4333-8333-333333333333', userId, null, 'queued', 1);
  store.updateJobStatus('33333333-3333-4333-8333-333333333333', 'complete', 3);

  assert.equal(store.markInterruptedJobs(10), 2);
  const status = (id: string) =>
    (store.database().prepare('SELECT status FROM jobs WHERE id = ?').get(id) as { status: string }).status;
  assert.equal(status('11111111-1111-4111-8111-111111111111'), 'interrupted');
  assert.equal(status('22222222-2222-4222-8222-222222222222'), 'interrupted');
  assert.equal(status('33333333-3333-4333-8333-333333333333'), 'complete');
  // Drugi poziv nema šta da mijenja.
  assert.equal(store.markInterruptedJobs(11), 0);
});
