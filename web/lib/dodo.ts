import DodoPayments from 'dodopayments';

import { config } from './config.ts';
import { db, transaction } from './db.ts';
import { setGrants } from './entitlement.ts';

const PRODUCT = 'holdfast-pro';
const PRICE_FRESH_MS = 5 * 60_000;

type User = { id: string; email: string };
type Settings = { productId: string; baseUrl: string };
type Payment = DodoPayments.Payment;

/**
 * Dodo Payments' hosted checkout, for a one-time price. Only a signed webhook can turn Pro on. The return page and
 * Restore can only confirm a purchase a webhook has recorded, or find that it was refunded.
 */
export function createDodoCheckout(dodo: DodoPayments, settings: Settings) {
  let price: { label: string; at: number } | undefined;

  /** Pro is sold once. A subscription also needs `subscription.*` events in `apply`, so it is refused until then. */
  async function oneTimePrice() {
    const product = await dodo.products.retrieve(settings.productId);
    if (product.price.type !== 'one_time_price') throw new Error('DODO_PRODUCT_ID must have a one-time price.');
    return product.price;
  }

  function grant(userId: string) {
    const paid = db().prepare('SELECT payment_id FROM dodo_purchase WHERE user_id = ? AND refunded = 0').all(userId);
    setGrants(userId, 'dodo', paid.map((row) => row.payment_id as string));
  }

  function recordPayment(payment: Payment) {
    const { product, userId } = payment.metadata;
    const ours = product === PRODUCT && payment.product_cart?.some((item) => item.product_id === settings.productId);
    if (!ours) return;
    if (!db().prepare('SELECT 1 FROM user WHERE id = ?').get(String(userId))) {
      console.error(`Payment ${payment.payment_id} is for an account that no longer exists.`);
      return;
    }
    db()
      .prepare(
        `INSERT INTO dodo_purchase (payment_id, user_id, refunded) VALUES (?, ?, ?)
         ON CONFLICT (payment_id) DO UPDATE SET user_id = excluded.user_id, refunded = max(refunded, excluded.refunded)`,
      )
      .run(payment.payment_id, String(userId), payment.refund_status === 'full' ? 1 : 0);
    grant(String(userId));
  }

  /** Kept even when the payment isn't known yet, because events can arrive in any order. */
  function recordRefund(paymentId: string) {
    const row = db()
      .prepare(
        `INSERT INTO dodo_purchase (payment_id, refunded) VALUES (?, 1)
         ON CONFLICT (payment_id) DO UPDATE SET refunded = 1 RETURNING user_id`,
      )
      .get(paymentId);
    if (row?.user_id) grant(row.user_id as string);
  }

  function apply(event: DodoPayments.UnwrapWebhookEvent) {
    if (event.type === 'payment.succeeded') recordPayment(event.data);
    if (event.type === 'refund.succeeded' && !event.data.is_partial) recordRefund(event.data.payment_id);
  }

  return {
    async start(user: User): Promise<string> {
      await oneTimePrice();
      const session = await dodo.checkoutSessions.create({
        product_cart: [{ product_id: settings.productId, quantity: 1 }],
        customer: { email: user.email },
        metadata: { product: PRODUCT, userId: user.id },
        return_url: `${settings.baseUrl}/checkout/return`,
        cancel_url: `${settings.baseUrl}/pro?cancelled=1`,
      });
      if (!session.checkout_url) throw new Error('Dodo returned no checkout address.');
      return session.checkout_url;
    },

    async sync(userId: string): Promise<void> {
      const known = db().prepare('SELECT payment_id FROM dodo_purchase WHERE user_id = ? AND refunded = 0').all(userId);
      for (const { payment_id: id } of known) {
        const payment = await dodo.payments.retrieve(id as string);
        if (payment.refund_status === 'full') recordRefund(payment.payment_id);
      }
      grant(userId);
    },

    async price(): Promise<string> {
      if (!price || Date.now() - price.at > PRICE_FRESH_MS) {
        const { currency, price: full, discount_bps, tax_inclusive } = await oneTimePrice();
        const amount = Math.round(full * (1 - (discount_bps ?? 0) / 10_000));
        const format = new Intl.NumberFormat('en', { style: 'currency', currency });
        const label = format.format(amount / 10 ** (format.resolvedOptions().maximumFractionDigits ?? 2));
        price = { label: `${label} once${tax_inclusive ? '' : ', plus any tax'}`, at: Date.now() };
      }
      return price.label;
    },

    /** False when the signature does not match. An event is remembered only once it has been applied. */
    webhook(rawBody: string, headers: Record<string, string>): boolean {
      let event: DodoPayments.UnwrapWebhookEvent;
      try {
        event = dodo.webhooks.unwrap(rawBody, { headers });
      } catch {
        return false;
      }
      transaction(() => {
        const first = db()
          .prepare('INSERT OR IGNORE INTO dodo_webhook (id, received_at) VALUES (?, ?)')
          .run(headers['webhook-id'], Date.now()).changes;
        if (first) apply(event);
      });
      return true;
    },
  };
}

let cached: ReturnType<typeof createDodoCheckout> | undefined;
export function dodoCheckout() {
  const { dodo, baseUrl } = config();
  if (!dodo) throw new Error('Dodo checkout is not configured.');
  return (cached ??= createDodoCheckout(
    new DodoPayments({ bearerToken: dodo.key, webhookKey: dodo.webhookKey, environment: 'test_mode' }),
    { productId: dodo.productId, baseUrl },
  ));
}
