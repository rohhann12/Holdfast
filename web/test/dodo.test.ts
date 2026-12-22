import assert from 'node:assert/strict';
import { before, beforeEach, test } from 'node:test';
import DodoPayments from 'dodopayments';
import { Webhook } from 'standardwebhooks';

import { addUser, testEnv } from './helpers.ts';

const KEY = `whsec_${Buffer.from('a webhook key for tests only').toString('base64')}`;
testEnv({ CHECKOUT_MODE: 'dodo', DODO_PAYMENTS_API_KEY: 'dodo_test_x', DODO_PAYMENTS_WEBHOOK_KEY: KEY, DODO_PRODUCT_ID: 'pdt_pro' });
await import('../scripts/migrate.ts');
const { db } = await import('../lib/db.ts');
const { planOf, setGrants } = await import('../lib/entitlement.ts');
const { createDodoCheckout } = await import('../lib/dodo.ts');
const { POST } = await import('../app/api/dodo/webhook/route.ts');

type Row = Record<string, unknown>;

/** Stands in for test.dodopayments.com; the real SDK builds the requests and checks the signatures. */
const fake = { price: {} as Row, refund: null as string | null, down: false, asked: [] as string[], created: [] as Row[] };
const dodo = new DodoPayments({
  bearerToken: 'dodo_test_x',
  webhookKey: KEY,
  environment: 'test_mode',
  maxRetries: 0,
  fetch: async (input, init) => {
    const url = new URL(String(input));
    assert.equal(url.origin, 'https://test.dodopayments.com');
    if (fake.down) return Response.json({ message: 'down' }, { status: 500 });
    const route = `${init?.method?.toUpperCase()} ${url.pathname}`;
    fake.asked.push(route);
    if (route === 'GET /products/pdt_pro') return Response.json({ product_id: 'pdt_pro', price: fake.price });
    if (route === 'POST /checkouts') {
      fake.created.push(JSON.parse(String(init?.body)));
      return Response.json({ session_id: 'cks_1', checkout_url: 'https://test.checkout.dodopayments.com/session/cks_1' });
    }
    if (route.startsWith('GET /payments/')) return Response.json({ payment_id: url.pathname.split('/').pop(), refund_status: fake.refund });
    throw new Error(`Unexpected ${route}`);
  },
});
const make = () => createDodoCheckout(dodo, { productId: 'pdt_pro', baseUrl: 'http://127.0.0.1:4399' });
const checkout = make();
const user = { id: 'buyer', email: 'buyer@holdfast.test' };

const paid = (over: Row = {}) => ({
  business_id: 'bus_1',
  type: 'payment.succeeded',
  timestamp: '2026-12-22T18:00:00Z',
  data: {
    payload_type: 'Payment',
    payment_id: 'pay_1',
    status: 'succeeded',
    refund_status: null,
    metadata: { product: 'holdfast-pro', userId: user.id },
    product_cart: [{ product_id: 'pdt_pro', quantity: 1 }],
    ...over,
  },
});
const refunded = (over: Row = {}) => ({
  business_id: 'bus_1',
  type: 'refund.succeeded',
  timestamp: '2026-12-22T19:00:00Z',
  data: { payload_type: 'Refund', refund_id: 'ref_1', payment_id: 'pay_1', is_partial: false, status: 'succeeded', ...over },
});

let sent = 0;
/** Through the real route, signed as Dodo signs it. */
async function deliver(event: Row, { id = `msg_${++sent}`, key = KEY, body = JSON.stringify(event), at = new Date() } = {}) {
  const headers = {
    'webhook-id': id,
    'webhook-timestamp': String(Math.floor(at.getTime() / 1000)),
    'webhook-signature': new Webhook(key).sign(id, at, JSON.stringify(event)),
  };
  return (await POST(new Request('http://127.0.0.1/api/dodo/webhook', { method: 'POST', headers, body }))).status;
}

before(() => addUser(db(), user.id));
beforeEach(() => {
  db().exec('DELETE FROM dodo_purchase; DELETE FROM dodo_webhook; DELETE FROM pro_grant;');
  Object.assign(fake, { price: { type: 'one_time_price', currency: 'USD', price: 1900, tax_inclusive: true }, refund: null, down: false, asked: [], created: [] });
});

test('checkout is tied to the signed-in account and grants nothing by itself', async () => {
  assert.equal(await checkout.start(user), 'https://test.checkout.dodopayments.com/session/cks_1');
  assert.deepEqual(fake.created[0], {
    product_cart: [{ product_id: 'pdt_pro', quantity: 1 }],
    customer: { email: user.email },
    metadata: { product: 'holdfast-pro', userId: user.id },
    return_url: 'http://127.0.0.1:4399/checkout/return',
    cancel_url: 'http://127.0.0.1:4399/pro?cancelled=1',
  });
  await checkout.sync(user.id);
  assert.equal(planOf(user.id), 'free');
});

test('the price comes from the product', async () => {
  assert.equal(await make().price(), '$19.00 once');
  fake.price = { ...fake.price, currency: 'JPY', price: 2000, tax_inclusive: false, discount_bps: 1000 };
  assert.equal(await make().price(), '¥1,800 once, plus any tax');
});

test('a subscription product is refused until its events are handled', async () => {
  fake.price = { type: 'recurring_price', currency: 'USD', price: 300 };
  await assert.rejects(checkout.start(user), /one-time price/);
  assert.equal(fake.created.length, 0);
});

test('a signed payment turns Pro on', async () => {
  assert.equal(await deliver(paid()), 200);
  assert.equal(planOf(user.id), 'pro');
});

test('forged, altered and old webhooks are refused', async () => {
  const other = `whsec_${Buffer.from('someone else entirely').toString('base64')}`;
  assert.equal(await deliver(paid(), { key: other }), 401);
  assert.equal(await deliver(refunded(), { body: JSON.stringify(paid()) }), 401);
  assert.equal(await deliver(paid(), { at: new Date(Date.now() - 3_600_000) }), 401);
  assert.equal((await POST(new Request('http://127.0.0.1/', { method: 'POST', body: JSON.stringify(paid()) }))).status, 401);
  assert.equal(planOf(user.id), 'free');
});

test('the same webhook-id is applied once', async () => {
  await deliver(paid(), { id: 'msg_same' });
  db().exec('DELETE FROM dodo_purchase; DELETE FROM pro_grant;');
  assert.equal(await deliver(paid(), { id: 'msg_same' }), 200);
  assert.equal(planOf(user.id), 'free');
});

test('a webhook that fails part-way is applied when Dodo sends it again', async () => {
  db().exec("CREATE TRIGGER broken BEFORE INSERT ON pro_grant BEGIN SELECT RAISE(ABORT, 'disk'); END;");
  await assert.rejects(deliver(paid(), { id: 'msg_retry' }));
  db().exec('DROP TRIGGER broken');
  assert.equal(planOf(user.id), 'free');
  assert.equal(await deliver(paid(), { id: 'msg_retry' }), 200);
  assert.equal(planOf(user.id), 'pro');
});

test('a full refund turns Pro off, a partial one does not', async () => {
  await deliver(paid());
  await deliver(refunded({ is_partial: true }));
  assert.equal(planOf(user.id), 'pro');
  await deliver(refunded());
  assert.equal(planOf(user.id), 'free');
});

test('a refund that arrives before its payment still counts', async () => {
  await deliver(refunded());
  await deliver(paid());
  assert.equal(planOf(user.id), 'free');
});

test('refunding one of two purchases leaves Pro on', async () => {
  await deliver(paid());
  await deliver(paid({ payment_id: 'pay_2' }));
  await deliver(refunded());
  assert.equal(planOf(user.id), 'pro');
});

test('other products and unknown accounts get nothing', async () => {
  for (const over of [
    { metadata: { product: 'something-else', userId: user.id } },
    { metadata: { product: 'holdfast-pro', userId: 'nobody' } },
    { product_cart: [{ product_id: 'pdt_cheap', quantity: 1 }] },
  ]) {
    assert.equal(await deliver(paid(over)), 200);
    assert.equal(planOf(user.id), 'free');
  }
});

test('restore brings back a recorded purchase and notices a refund', async () => {
  await deliver(paid());
  db().exec('DELETE FROM pro_grant');
  await checkout.sync(user.id);
  assert.equal(planOf(user.id), 'pro');
  assert.deepEqual(fake.asked, ['GET /payments/pay_1']);
  fake.refund = 'full';
  await checkout.sync(user.id);
  assert.equal(planOf(user.id), 'free');
});

test('when Dodo is down the last confirmed plan stays', async () => {
  await deliver(paid());
  fake.down = true;
  await assert.rejects(checkout.sync(user.id));
  assert.equal(planOf(user.id), 'pro');
});

test('a demo purchase never counts in Dodo mode', () => {
  setGrants(user.id, 'demo', ['order-1']);
  assert.equal(planOf(user.id), 'free');
});
