import { randomUUID } from 'node:crypto';

import { db } from './db.ts';
import { setGrants } from './entitlement.ts';

/** A stand-in for a payment provider, on localhost only. No card, no charge, no outside service. */
export type DemoOrder = { id: string; status: 'open' | 'paid' | 'cancelled' | 'refunded' };

const move = (id: string, userId: string, from: DemoOrder['status'], to: DemoOrder['status']) =>
  db().prepare('UPDATE demo_order SET status = ? WHERE id = ? AND user_id = ? AND status = ?').run(to, id, userId, from)
    .changes === 1;

export const demoCheckout = {
  async start(user: { id: string }): Promise<string> {
    const id = randomUUID();
    db().prepare("INSERT INTO demo_order VALUES (?, ?, 'open', ?)").run(id, user.id, Date.now());
    return `/checkout/demo/${id}`;
  },

  async sync(userId: string): Promise<void> {
    const paid = db().prepare("SELECT id FROM demo_order WHERE user_id = ? AND status = 'paid'").all(userId);
    setGrants(userId, 'demo', paid.map((row) => row.id as string));
  },

  find: (id: string, userId: string) =>
    db().prepare('SELECT id, status FROM demo_order WHERE id = ? AND user_id = ?').get(id, userId) as
      | DemoOrder
      | undefined,

  approve: (id: string, userId: string) => move(id, userId, 'open', 'paid'),
  cancel: (id: string, userId: string) => move(id, userId, 'open', 'cancelled'),

  async refund(userId: string): Promise<void> {
    db().prepare("UPDATE demo_order SET status = 'refunded' WHERE user_id = ? AND status = 'paid'").run(userId);
    await this.sync(userId);
  },
};
