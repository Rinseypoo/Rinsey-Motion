import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { AccountStore, newAccountProblem, sha256 } from '../src/core/account';
import { tempStore } from './nodeStore';

test('the scramble is SHA-256', () => {
  for (const text of ['', 'abc', 'a'.repeat(55), 'b'.repeat(56), 'c'.repeat(200), 'pässword 🎬']) {
    assert.equal(sha256(text), createHash('sha256').update(text).digest('hex'), text);
  }
});

test('an account is made, logged out of and into', () => {
  const fs = tempStore().store;
  const accounts = new AccountStore(fs);
  assert.equal(accounts.load(), null);
  accounts.create('  Rinsey ', 'secret1');
  assert.equal(accounts.load()?.name, 'Rinsey');
  assert.equal(accounts.load()?.signedIn, true);
  assert.ok(!fs.read('account.json')!.includes('secret1'));
  accounts.signOut();
  assert.equal(accounts.load()?.signedIn, false);
  assert.equal(accounts.signIn('rinsey', 'wrong!'), false);
  assert.equal(accounts.signIn('someone', 'secret1'), false);
  assert.equal(accounts.load()?.signedIn, false);
  assert.equal(accounts.signIn('RINSEY', 'secret1'), true);
  assert.equal(accounts.load()?.signedIn, true);
  accounts.remove();
  assert.equal(accounts.load(), null);
});

test('a weak or mistyped new account is explained', () => {
  assert.equal(newAccountProblem('Rinsey', 'secret1', 'secret1'), null);
  assert.match(newAccountProblem('ab', 'secret1', 'secret1')!, /username/);
  assert.match(newAccountProblem('Rinsey', '123', '123')!, /6 characters/);
  assert.match(newAccountProblem('Rinsey', 'secret1', 'secret2')!, /not the same/);
});
