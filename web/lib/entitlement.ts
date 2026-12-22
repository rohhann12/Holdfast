import { createHmac } from 'node:crypto';

import { config } from './config.ts';
import { db, transaction } from './db.ts';

export type Plan = 'free' | 'pro';
export type Provider = 'dodo' | 'demo';

const GRANT_SECONDS = 3500;

/** Only purchases confirmed by the checkout this server is running count, so demo purchases never carry over to Dodo. */
export function planOf(userId: string): Plan {
  const row = db()
    .prepare('SELECT 1 FROM pro_grant WHERE user_id = ? AND provider = ? LIMIT 1')
    .get(userId, config().checkout);
  return row ? 'pro' : 'free';
}

/** Replaces what `provider` has confirmed for this user with its current answer. */
export function setGrants(userId: string, provider: Provider, refs: string[]): void {
  transaction(() => {
    db().prepare('DELETE FROM pro_grant WHERE user_id = ? AND provider = ?').run(userId, provider);
    const insert = db().prepare('INSERT INTO pro_grant (provider, ref, user_id, granted_at) VALUES (?, ?, ?, ?)');
    for (const ref of refs) insert.run(provider, ref, userId, Date.now());
  });
}

/** A short-lived proof the relay checks on its own. Only call this for a Pro account. */
export function signGrant(macId: string, now = Date.now()): string {
  const claims = { macId, plan: 'pro', mode: 'test', exp: Math.floor(now / 1000) + GRANT_SECONDS };
  const payload = Buffer.from(JSON.stringify(claims)).toString('base64url');
  return `${payload}.${createHmac('sha256', config().entitlementSecret).update(payload).digest('hex')}`;
}
