import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** Points the server modules at a throwaway database. Call before importing anything from lib/. */
export function testEnv(extra: Record<string, string> = {}): Record<string, string> {
  const env = {
    BASE_URL: 'http://127.0.0.1:4399',
    BETTER_AUTH_SECRET: 'test-auth-secret-0123456789abcdef0123456789',
    ENTITLEMENT_SECRET: 'test-entitlement-secret',
    DATABASE_FILE: join(mkdtempSync(join(tmpdir(), 'holdfast-web-')), 'test.db'),
    ...extra,
  };
  Object.assign(process.env, env);
  return env;
}

export function addUser(db: { prepare(sql: string): { run(...values: string[]): unknown } }, id: string): void {
  db.prepare("INSERT INTO user (id, name, email, emailVerified, createdAt, updatedAt) VALUES (?, ?, ?, 0, '2026-12-22', '2026-12-22')").run(id, id, `${id}@holdfast.test`);
}
