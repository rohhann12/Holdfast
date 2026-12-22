import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { config } from './config.ts';
import { dataDir } from './db.ts';

export async function sendMail(to: string, subject: string, text: string): Promise<void> {
  const { mail } = config();
  if (!mail) {
    const outbox = join(dataDir(), 'outbox');
    mkdirSync(outbox, { recursive: true, mode: 0o700 });
    writeFileSync(join(outbox, `${Date.now()}.txt`), `To: ${to}\nSubject: ${subject}\n\n${text}\n`, { mode: 0o600 });
    return;
  }
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${mail.key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: mail.from, to, subject, text }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`Mail was not accepted (${response.status}).`);
}
