// Pomoćnik za testove: pravi račun u memoriji i sesiju, da testovi koriste sesiju (ne SERVER_TOKEN).
import { AccountStore } from '../auth/store.js';
import { issueSession } from '../auth/session.js';

export interface TestAuth {
  store: AccountStore;
  token: string;
  userId: number;
}

export function testAuth(): TestAuth {
  const store = new AccountStore(':memory:');
  // Hash lozinke nije potreban za sesiju; ovdje se koristi kratka vrijednost.
  const userId = store.createUser('test@example.com', 'test-hash-not-used', true);
  const { token } = issueSession(store, userId);
  return { store, token, userId };
}
