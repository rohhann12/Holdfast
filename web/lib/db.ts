import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const shared = globalThis as { holdfastDb?: DatabaseSync };

export const dataDir = () => dirname(databaseFile());
const databaseFile = () => resolve(/* turbopackIgnore: true */ process.env.DATABASE_FILE || '.data/holdfast.db');

export function db(): DatabaseSync {
  if (!shared.holdfastDb) {
    mkdirSync(dataDir(), { recursive: true, mode: 0o700 });
    shared.holdfastDb = new DatabaseSync(databaseFile());
    shared.holdfastDb.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 3000; PRAGMA foreign_keys = ON;');
  }
  return shared.holdfastDb;
}

/** Runs after Better Auth has created its own tables. */
export function createTables(): void {
  db().exec(`
    CREATE TABLE IF NOT EXISTS pro_grant (
      provider TEXT NOT NULL,
      ref TEXT NOT NULL,
      user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
      granted_at INTEGER NOT NULL,
      PRIMARY KEY (provider, ref)
    );
    CREATE INDEX IF NOT EXISTS pro_grant_user ON pro_grant (user_id);

    CREATE TABLE IF NOT EXISTS dodo_purchase (
      payment_id TEXT PRIMARY KEY,
      user_id TEXT REFERENCES user(id) ON DELETE CASCADE,
      refunded INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS dodo_webhook (
      id TEXT PRIMARY KEY,
      received_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS demo_order (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
      status TEXT NOT NULL CHECK (status IN ('open', 'paid', 'cancelled', 'refunded')),
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS device_request (
      device_code_hash TEXT PRIMARY KEY,
      user_code TEXT NOT NULL UNIQUE,
      client TEXT NOT NULL CHECK (client IN ('mac', 'phone')),
      name TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'denied')),
      user_id TEXT REFERENCES user(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS device (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      client TEXT NOT NULL CHECK (client IN ('mac', 'phone')),
      name TEXT NOT NULL,
      mac_id TEXT,
      created_at INTEGER NOT NULL,
      last_seen_at INTEGER NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS device_mac ON device (user_id, mac_id) WHERE mac_id IS NOT NULL;
  `);
}

/** Joins the transaction already open, if there is one. */
export function transaction<T>(run: () => T): T {
  if (db().isTransaction) return run();
  db().exec('BEGIN IMMEDIATE');
  try {
    const result = run();
    db().exec('COMMIT');
    return result;
  } catch (error) {
    db().exec('ROLLBACK');
    throw error;
  }
}
