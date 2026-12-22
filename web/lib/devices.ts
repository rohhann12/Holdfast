import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto';

import { db, transaction } from './db.ts';

export const MAC_LIMIT = 5;
const REQUEST_MS = 10 * 60_000;
const LETTERS = 'BCDFGHJKLMNPQRSTVWXZ';

export type Client = 'mac' | 'phone';
export type Device = { id: string; client: Client; name: string; lastSeenAt: number };
export type DeviceRequest = { userCode: string; client: Client; name: string };

const hash = (secret: string) => createHash('sha256').update(secret).digest('hex');
const pick = (alphabet: string, count: number) =>
  Array.from({ length: count }, () => alphabet[randomInt(alphabet.length)]).join('');

export function startDevice(client: Client, name: string, now = Date.now()) {
  const deviceCode = randomBytes(32).toString('hex');
  const userCode = `${pick(LETTERS, 4)}-${pick('0123456789', 4)}`;
  db().prepare('DELETE FROM device_request WHERE expires_at <= ?').run(now);
  db()
    .prepare("INSERT INTO device_request VALUES (?, ?, ?, ?, 'pending', NULL, ?)")
    .run(hash(deviceCode), userCode, client, name, now + REQUEST_MS);
  return { deviceCode, userCode, expiresIn: REQUEST_MS / 1000 };
}

export function normalizeUserCode(input: string): string {
  const code = input.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}

export function findRequest(userCode: string, now = Date.now()): DeviceRequest | undefined {
  return db()
    .prepare(
      "SELECT user_code AS userCode, client, name FROM device_request WHERE user_code = ? AND status = 'pending' AND expires_at > ?",
    )
    .get(userCode, now) as DeviceRequest | undefined;
}

export function answerRequest(userCode: string, userId: string, allow: boolean, now = Date.now()): boolean {
  return (
    db()
      .prepare(
        "UPDATE device_request SET status = ?, user_id = ? WHERE user_code = ? AND status = 'pending' AND expires_at > ?",
      )
      .run(allow ? 'approved' : 'denied', userId, userCode, now).changes === 1
  );
}

type Claim = { state: 'pending' | 'denied' | 'expired' } | { state: 'ready'; accessToken: string };

/** Hands out the access token once; only its hash is kept. */
export function claimDevice(deviceCode: string, now = Date.now()): Claim {
  return transaction(() => {
    const key = hash(deviceCode);
    const row = db().prepare('SELECT * FROM device_request WHERE device_code_hash = ? AND expires_at > ?').get(key, now);
    if (!row) return { state: 'expired' };
    if (row.status === 'pending') return { state: 'pending' };
    db().prepare('DELETE FROM device_request WHERE device_code_hash = ?').run(key);
    if (row.status === 'denied') return { state: 'denied' };
    const accessToken = randomBytes(32).toString('hex');
    db()
      .prepare('INSERT INTO device VALUES (?, ?, ?, ?, ?, NULL, ?, ?)')
      .run(randomUUID(), row.user_id, hash(accessToken), row.client, row.name, now, now);
    return { state: 'ready', accessToken };
  });
}

export type DeviceSession = { id: string; userId: string; email: string; client: Client; macId: string | null };

export function deviceFor(accessToken: string, now = Date.now()): DeviceSession | undefined {
  const row = db()
    .prepare(
      `SELECT device.id, device.user_id AS userId, user.email, device.client, device.mac_id AS macId
       FROM device JOIN user ON user.id = device.user_id WHERE device.token_hash = ?`,
    )
    .get(hash(accessToken)) as DeviceSession | undefined;
  if (row) db().prepare('UPDATE device SET last_seen_at = ? WHERE id = ?').run(now, row.id);
  return row;
}

/** Ties a Mac's token to the first id it reports, so one sign-in cannot unlock any number of Macs. */
export function bindMac(device: DeviceSession, macId: string): 'ok' | 'mac_mismatch' | 'too_many_macs' {
  if (device.macId) return device.macId === macId ? 'ok' : 'mac_mismatch';
  return transaction(() => {
    db().prepare('DELETE FROM device WHERE user_id = ? AND mac_id = ?').run(device.userId, macId);
    const row = db().prepare('SELECT count(*) AS macs FROM device WHERE user_id = ? AND mac_id IS NOT NULL').get(device.userId);
    if ((row?.macs as number) >= MAC_LIMIT) return 'too_many_macs';
    db().prepare('UPDATE device SET mac_id = ? WHERE id = ?').run(macId, device.id);
    return 'ok';
  });
}

export const devicesOf = (userId: string) =>
  db()
    .prepare('SELECT id, client, name, last_seen_at AS lastSeenAt FROM device WHERE user_id = ? ORDER BY created_at')
    .all(userId) as Device[];

export function removeDevice(id: string, userId: string): void {
  db().prepare('DELETE FROM device WHERE id = ? AND user_id = ?').run(id, userId);
}
