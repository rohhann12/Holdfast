/** Creates a Free and a Pro test account on the running local server, through the site's own pages. */
import { randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';

const base = process.env.BASE_URL || 'http://127.0.0.1:4310';
if (process.env.CHECKOUT_MODE !== 'demo') throw new Error('Test accounts need CHECKOUT_MODE=demo.');

const browser = await chromium.launch({ channel: 'chrome' });
const run = Date.now().toString(36);
const lines: string[] = [];
for (const plan of ['free', 'pro']) {
  const email = `${plan}-${run}@holdfast.test`;
  const password = randomBytes(9).toString('base64url');
  const page = await browser.newPage();
  await page.goto(`${base}/signup?next=${plan === 'pro' ? '/pro' : '/account'}`);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Create account' }).click();
  if (plan === 'pro') {
    await page.getByRole('button', { name: 'Continue to test checkout' }).click();
    await page.getByRole('button', { name: 'Complete demo purchase' }).click();
  }
  await page.getByRole('heading', { name: plan === 'pro' ? 'Pro is on' : 'You’re on Free' }).waitFor();
  lines.push(`${plan}\t${email}\t${password}`);
  await page.close();
}
await browser.close();
writeFileSync('.data/test-accounts.txt', `${lines.join('\n')}\n`, { mode: 0o600 });
console.log('Wrote .data/test-accounts.txt (plan, email, password).');
