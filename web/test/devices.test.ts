import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { before, test } from 'node:test';

import { addUser, testEnv } from './helpers.ts';

testEnv({ CHECKOUT_MODE: 'demo' });
await import('../scripts/migrate.ts');
const { db } = await import('../lib/db.ts');
const devices = await import('../lib/devices.ts');
const { signGrant } = await import('../lib/entitlement.ts');
const { allow } = await import('../lib/rate-limit.ts');

const mac = (n: number) => n.toString(16).padStart(32, '0');
function signIn(userId: string) {
  const { deviceCode, userCode } = devices.startDevice('mac', 'Test Mac');
  assert.ok(devices.answerRequest(userCode, userId, true));
  const claim = devices.claimDevice(deviceCode);
  assert.equal(claim.state, 'ready');
  return claim.state === 'ready' ? claim.accessToken : '';
}
const bind = (token: string, macId: string) => devices.bindMac(devices.deviceFor(token)!, macId);

before(() => ['ann', 'bob', 'cap'].forEach((id) => addUser(db(), id)));

test('a code needs approval and hands out its token once', () => {
  const { deviceCode, userCode } = devices.startDevice('mac', 'Test Mac');
  assert.match(userCode, /^[A-Z]{4}-\d{4}$/);
  assert.equal(devices.claimDevice(deviceCode).state, 'pending');
  assert.equal(devices.findRequest(devices.normalizeUserCode(userCode.toLowerCase().replace('-', ' ')))?.name, 'Test Mac');
  assert.ok(devices.answerRequest(userCode, 'ann', true));
  assert.equal(devices.answerRequest(userCode, 'bob', true), false);
  assert.equal(devices.claimDevice(deviceCode).state, 'ready');
  assert.equal(devices.claimDevice(deviceCode).state, 'expired');
});

test('denied and expired codes give no token', () => {
  const denied = devices.startDevice('mac', 'Test Mac');
  devices.answerRequest(denied.userCode, 'ann', false);
  assert.equal(devices.claimDevice(denied.deviceCode).state, 'denied');
  const old = devices.startDevice('mac', 'Test Mac', Date.now() - 601_000);
  assert.equal(devices.answerRequest(old.userCode, 'ann', true), false);
  assert.equal(devices.claimDevice(old.deviceCode).state, 'expired');
});

test('a token works for one Mac only, and signing in again replaces the old one', () => {
  const first = signIn('bob');
  assert.equal(bind(first, mac(1)), 'ok');
  assert.equal(bind(first, mac(1)), 'ok');
  assert.equal(bind(first, mac(2)), 'mac_mismatch');
  assert.equal(bind(signIn('bob'), mac(1)), 'ok');
  assert.equal(devices.deviceFor(first), undefined);
});

test('an account can sign in a limited number of Macs, and removing one frees a place', () => {
  for (let i = 0; i < devices.MAC_LIMIT; i++) assert.equal(bind(signIn('cap'), mac(i)), 'ok');
  const extra = signIn('cap');
  assert.equal(bind(extra, mac(99)), 'too_many_macs');
  const [oldest] = devices.devicesOf('cap');
  devices.removeDevice(oldest.id, 'ann');
  assert.equal(bind(extra, mac(99)), 'too_many_macs');
  devices.removeDevice(oldest.id, 'cap');
  assert.equal(bind(extra, mac(99)), 'ok');
});

test('the grant is what the relay checks', () => {
  const now = 1_800_000_000_000;
  const [payload, signature] = signGrant(mac(7), now).split('.');
  assert.deepEqual(JSON.parse(Buffer.from(payload, 'base64url').toString()), { macId: mac(7), plan: 'pro', mode: 'test', exp: 1_800_003_500 });
  assert.equal(signature, createHmac('sha256', 'test-entitlement-secret').update(payload).digest('hex'));
});

test('the limiter resets after its window', () => {
  assert.ok(allow('k', 2, 1000, 0) && allow('k', 2, 1000, 1));
  assert.equal(allow('k', 2, 1000, 2), false);
  assert.ok(allow('k', 2, 1000, 1000));
});
