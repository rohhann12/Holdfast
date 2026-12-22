import assert from 'node:assert/strict';
import { test } from 'node:test';

import { readConfig } from '../lib/config.ts';
import { nextPath } from '../lib/next-path.ts';

const base = { BETTER_AUTH_SECRET: 'a', ENTITLEMENT_SECRET: 'b' };
const dodo = { ...base, CHECKOUT_MODE: 'dodo', DODO_PAYMENTS_WEBHOOK_KEY: 'whsec_x', DODO_PRODUCT_ID: 'pdt_x' };
const hosted = { ...base, BASE_URL: 'https://holdfast.example', RESEND_API_KEY: 'k', EMAIL_FROM: 'a@b.c' };

test('nothing is on sale unless a checkout is chosen', () => {
  assert.equal(readConfig(base).checkout, 'off');
});

test('demo checkout is refused off localhost', () => {
  assert.throws(() => readConfig({ ...hosted, CHECKOUT_MODE: 'demo' }), /only runs on localhost/);
  assert.equal(readConfig({ ...base, CHECKOUT_MODE: 'demo' }).checkout, 'demo');
});

test('only Dodo test keys are accepted', () => {
  for (const key of ['dodo_live_x', 'x']) {
    assert.throws(() => readConfig({ ...dodo, DODO_PAYMENTS_API_KEY: key }), /Only Dodo test keys/);
  }
  assert.equal(readConfig({ ...dodo, DODO_PAYMENTS_API_KEY: 'dodo_test_x' }).dodo?.key, 'dodo_test_x');
  assert.throws(() => readConfig(dodo), /DODO_PAYMENTS_API_KEY/);
  assert.throws(() => readConfig({ ...dodo, DODO_PAYMENTS_API_KEY: 'dodo_live_x' }), (error: Error) => !error.message.includes('live_x'));
});

test('a hosted copy needs https and real mail', () => {
  assert.throws(() => readConfig({ ...hosted, BASE_URL: 'http://holdfast.example' }), /https/);
  assert.throws(() => readConfig({ ...hosted, RESEND_API_KEY: '' }), /RESEND_API_KEY/);
});

test('sign-in only returns to this site', () => {
  assert.equal(nextPath('/device?code=ABCD-1234'), '/device?code=ABCD-1234');
  for (const bad of ['//evil.example', '/\\evil.example', '/\t/evil.example', 'https://evil.example', undefined]) {
    assert.equal(nextPath(bad), '/account');
  }
});
