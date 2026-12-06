// Brisanje test računa: plan bez brisanja, odbijanje vlasnika, tačna potvrda i brojevi vlasnika prije/poslije.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { AccountStore } from './store.js';
import { AttachmentStore } from '../attachments/store.js';
import { confirmationMatches, executeUserDeletion, ownerEmailFromEnv, planUserDeletion } from './delete-user.js';

// Vlasnik za testove: dolazi iz parametra, ne iz stvarnog okruženja.
const OWNER_EMAIL = 'owner@example.com';

function setup() {
  const accounts = new AccountStore(':memory:');
  const attachments = new AttachmentStore(':memory:');
  const owner = accounts.createUser(OWNER_EMAIL, randomBytes(8).toString('hex'), true);
  const test = accounts.createUser('test@test.invalid', randomBytes(8).toString('hex'), false);
  const db = accounts.database();
  db.prepare("INSERT INTO conversations (id, user_id, created_at, updated_at) VALUES ('c-owner', ?, 1, 1)").run(owner);
  db.prepare("INSERT INTO conversations (id, user_id, created_at, updated_at) VALUES ('c-test', ?, 1, 1)").run(test);
  db.prepare("INSERT INTO messages (id, conversation_id, user_id, role, content, created_at) VALUES ('m-test', 'c-test', ?, 'user', 'x', 1)").run(test);
  attachments.insert({ ownerId: owner, kind: 'pdf', name: 'vlasnik.pdf', size: 1, units: 1, summary: {} }, [{ locator: 'str. 1', text: 'a' }], []);
  attachments.insert({ ownerId: test, kind: 'csv', name: 'test.csv', size: 1, units: 1, summary: {} }, [{ locator: 'red 2', text: 'b' }], []);
  return { accounts, attachments, owner, test };
}

test('OWNER_EMAIL se čita iz okruženja, normalizovan', () => {
  assert.equal(ownerEmailFromEnv({}), '');
  assert.equal(ownerEmailFromEnv({ OWNER_EMAIL: '  Owner@Example.COM ' }), 'owner@example.com');
});

test('bez OWNER_EMAIL nijedno brisanje nije dozvoljeno', () => {
  const { accounts, attachments } = setup();
  assert.deepEqual(planUserDeletion(accounts, attachments, 'test@test.invalid', ''), { ok: false, reason: 'owner_not_configured' });
});

test('plan računa podatke bez brisanja', () => {
  const { accounts, attachments, test } = setup();
  const plan = planUserDeletion(accounts, attachments, 'test@test.invalid', OWNER_EMAIL);
  assert.equal(plan.ok, true);
  if (plan.ok) {
    assert.equal(plan.userId, test);
    assert.equal(plan.counts.conversations, 1);
    assert.equal(plan.counts.messages, 1);
    assert.equal(plan.counts.attachments, 1);
  }
  assert.notEqual(accounts.findUserByEmail('test@test.invalid'), undefined, 'račun ostaje posle plana');
});

test('račun vlasnika se ne briše, ni za plan', () => {
  const { accounts, attachments } = setup();
  assert.deepEqual(planUserDeletion(accounts, attachments, OWNER_EMAIL, OWNER_EMAIL), { ok: false, reason: 'owner' });
});

test('nepostojeći e-mail: nije pronađen', () => {
  const { accounts, attachments } = setup();
  assert.deepEqual(planUserDeletion(accounts, attachments, 'nema@test.invalid', OWNER_EMAIL), { ok: false, reason: 'not_found' });
});

test('potvrda mora biti tačan e-mail', () => {
  assert.equal(confirmationMatches('test@test.invalid', 'test@test.invalid'), true);
  assert.equal(confirmationMatches('  Test@Test.invalid ', 'test@test.invalid'), true);
  assert.equal(confirmationMatches('', 'test@test.invalid'), false);
  assert.equal(confirmationMatches('drugi@test.invalid', 'test@test.invalid'), false);
});

test('brisanje briše samo test račun; vlasnik ostaje netaknut', () => {
  const { accounts, attachments, owner, test } = setup();
  const db = accounts.database();
  const ownerBefore = {
    conv: Number((db.prepare('SELECT COUNT(*) c FROM conversations WHERE user_id = ?').get(owner) as { c: number }).c),
    att: attachments.countForOwner(owner),
  };
  executeUserDeletion(accounts, attachments, test, 'test@test.invalid');
  assert.equal(accounts.findUserByEmail('test@test.invalid'), undefined);
  assert.notEqual(accounts.findUserByEmail(OWNER_EMAIL), undefined);
  assert.equal(Number((db.prepare('SELECT COUNT(*) c FROM conversations WHERE user_id = ?').get(owner) as { c: number }).c), ownerBefore.conv);
  assert.equal(attachments.countForOwner(owner), ownerBefore.att);
  assert.equal(attachments.countForOwner(test), 0);
  assert.equal(Number((db.prepare('SELECT COUNT(*) c FROM messages WHERE user_id = ?').get(test) as { c: number }).c), 0);
  accounts.close();
  attachments.close();
});
