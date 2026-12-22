import assert from 'node:assert/strict';
import { type ChildProcess, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { after, before, test } from 'node:test';
import { type Browser, type BrowserContext, chromium, type Page } from 'playwright-core';

import release from '../lib/release.json' with { type: 'json' };
import { testEnv } from '../test/helpers.ts';

const base = 'http://127.0.0.1:4399';
const env = testEnv({ CHECKOUT_MODE: 'demo' });
const macId = 'ab'.repeat(16);
let server: ChildProcess;
let browser: Browser;
let context: BrowserContext;
let page: Page;
let token = '';

const post = (path: string, body: unknown, headers = {}) =>
  fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
const entitlement = (id = macId, bearer = token) =>
  fetch(`${base}/api/entitlement?macId=${id}`, { headers: { Authorization: `Bearer ${bearer}` } });
const click = (name: string) => page.getByRole('button', { name, exact: true }).click();
const heading = (name: string) => page.getByRole('heading', { name }).waitFor({ timeout: 10_000 });

async function signUp(on: Page, email: string, next = '/account') {
  await on.goto(`${base}/signup?next=${encodeURIComponent(next)}`);
  await on.getByLabel('Email').fill(email);
  await on.getByLabel('Password').fill('correct horse battery');
  await on.getByRole('button', { name: 'Create account' }).click();
}

before(async () => {
  await import('../scripts/migrate.ts');
  server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-H', '127.0.0.1', '-p', '4399'], {
    env: { ...process.env, ...env, NODE_ENV: 'production' },
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  for (let i = 0; i < 80; i++) {
    if (await fetch(base).then((response) => response.ok, () => false)) break;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  browser = await chromium.launch({ channel: 'chrome' });
  context = await browser.newContext();
  page = await context.newPage();
  page.setDefaultTimeout(10_000);
});
after(async () => {
  await browser?.close();
  server?.kill();
});

test('the entitlement needs a device token', async () => {
  assert.equal((await fetch(`${base}/api/entitlement?macId=${macId}`)).status, 401);
  assert.equal((await entitlement(macId, 'f'.repeat(64))).status, 401);
  assert.equal((await post('/api/device/start', { client: 'toaster', deviceName: 'x' })).status, 400);
  assert.equal((await post('/api/dodo/webhook', {})).status, 404);
});

test('a new account is Free', async () => {
  await signUp(page, 'ann@holdfast.test');
  await heading('You’re on Free');
});

test('a Mac signs in through the browser and gets no grant on Free', async () => {
  const started = await (await post('/api/device/start', { client: 'mac', deviceName: 'Ann’s MacBook' })).json();
  assert.equal(new URL(started.verifyUrl).origin, base);
  assert.equal((await post('/api/device/token', { deviceCode: started.deviceCode })).status, 202);
  await page.goto(started.verifyUrl);
  await page.getByText(started.userCode, { exact: true }).waitFor();
  await heading('Sign in on “Ann’s MacBook”?');
  assert.equal((await post('/api/device/token', { deviceCode: started.deviceCode })).status, 202);
  await click('Allow');
  await heading('You’re signed in');
  const claimed = await post('/api/device/token', { deviceCode: started.deviceCode });
  assert.equal(claimed.status, 200);
  token = (await claimed.json()).accessToken;
  assert.equal((await post('/api/device/token', { deviceCode: started.deviceCode })).status, 410);
  assert.deepEqual(await (await entitlement()).json(), {
    account: { email: 'ann@holdfast.test' }, plan: 'free', mode: 'test', grant: null,
  });
});

test('reaching the return page without paying does not grant Pro', async () => {
  await page.goto(`${base}/pro`);
  await click('Continue to test checkout');
  await page.getByText('Local demo', { exact: true }).waitFor();
  const order = page.url();
  await page.goto(`${base}/checkout/return`);
  await page.getByText('isn’t confirmed yet').waitFor();
  await heading('You’re on Free');

  const stranger = await browser.newContext();
  const other = await stranger.newPage();
  await signUp(other, 'bob@holdfast.test');
  await other.getByRole('heading', { name: 'You’re on Free' }).waitFor();
  assert.equal((await other.goto(order))?.status(), 404);
  await stranger.close();

  await page.goto(order);
  await click('Cancel');
  await page.getByText('Nothing was bought').waitFor();
});

test('a completed demo purchase turns Pro on for the site and the Mac', async () => {
  await click('Continue to test checkout');
  await click('Complete demo purchase');
  await heading('Pro is on');
  const { plan, grant } = await (await entitlement()).json();
  assert.equal(plan, 'pro');
  const claims = JSON.parse(Buffer.from(grant.split('.')[0], 'base64url').toString());
  assert.equal(claims.macId, macId);
  assert.ok(claims.exp <= Date.now() / 1000 + 3600);
  assert.equal((await entitlement('cd'.repeat(16))).status, 403);
  await page.goto(`${base}/pro`);
  await heading('Pro is on');
});

test('restore confirms Pro, and a refund takes it away', async () => {
  await click('Restore purchase');
  await page.getByText('Purchase found').waitFor();
  await click('Refund demo purchase');
  await heading('You’re on Free');
  assert.equal((await (await entitlement()).json()).grant, null);
  await click('Restore purchase');
  await page.getByText('There’s no Pro purchase').waitFor();
});

test('signing a Mac out on the site revokes its token', async () => {
  await click('Sign out Ann’s MacBook');
  await page.getByText('No Mac is signed in').waitFor();
  assert.equal((await entitlement()).status, 401);
});

test('a password can be reset, and the old one stops working', async () => {
  await click('Sign out');
  await page.waitForURL(`${base}/`);
  await page.goto(`${base}/forgot`);
  await page.getByLabel('Email').fill('ann@holdfast.test');
  await click('Send reset link');
  await page.getByRole('status').waitFor();
  const outbox = join(dirname(env.DATABASE_FILE), 'outbox');
  const link = /http\S+/.exec(readFileSync(join(outbox, readdirSync(outbox)[0]), 'utf8'))![0];
  await page.goto(link);
  await page.getByLabel('New password').fill('another long password');
  await click('Save password');
  await page.waitForURL(`${base}/login`);
  await page.getByLabel('Email').fill('ann@holdfast.test');
  await page.getByLabel('Password').fill('correct horse battery');
  await click('Sign in');
  await page.getByRole('main').getByRole('alert').waitFor();
  await page.getByLabel('Password').fill('another long password');
  await click('Sign in');
  await heading('You’re on Free');
});

test('another site cannot sign someone in', async () => {
  const response = await post('/api/auth/sign-in/email', { email: 'ann@holdfast.test', password: 'another long password' }, {
    Origin: 'https://evil.example', Cookie: 'x=1',
  });
  assert.equal(response.status, 403);
});

test('the hero demo runs, extends and ends', async () => {
  const demo = await browser.newPage({ reducedMotion: 'reduce', viewport: { width: 1280, height: 860 } });
  await demo.goto(base);
  const phone = demo.getByRole('group', { name: 'Holdfast on the phone, demo' });
  const mac = demo.getByRole('group', { name: 'Holdfast on the Mac, demo' });
  await mac.getByRole('timer', { name: '1h left' }).waitFor();
  await phone.getByRole('button', { name: 'Add 1 hour' }).click();
  await mac.getByRole('timer', { name: '2h left' }).waitFor();
  await phone.getByRole('button', { name: 'Take off 15 minutes' }).click();
  await mac.getByRole('timer', { name: '1h 45m left' }).waitFor();
  await phone.getByRole('button', { name: 'End session' }).click();
  await mac.getByText('Keep it awake for').waitFor();
  const slider = phone.getByRole('slider');
  await slider.press('ArrowRight');
  assert.equal(await slider.getAttribute('aria-valuetext'), '2 hours');
  await phone.getByRole('button', { name: 'Keep awake' }).click();
  await mac.getByRole('timer', { name: '2h left' }).waitFor();
  await mac.getByRole('button', { name: 'End session' }).click();
  await mac.getByRole('button', { name: 'Keep awake for 8 hours' }).click();
  await phone.getByText('Online, held awake').waitFor();
  await mac.getByRole('timer', { name: '8h left' }).waitFor();
  assert.equal(await phone.getByRole('button', { name: 'Add 15 minutes' }).isDisabled(), true);
  await demo.close();
});

test('pulling the ring on the phone changes the time on the Mac', async () => {
  const demo = await browser.newPage({ reducedMotion: 'reduce', viewport: { width: 1440, height: 900 } });
  await demo.goto(base);
  const mac = demo.getByRole('group', { name: 'Holdfast on the Mac, demo' });
  await mac.getByRole('timer', { name: '1h left' }).waitFor();
  const ring = demo.getByRole('slider', { name: 'Time left' });
  const box = (await ring.boundingBox())!;
  const at = (stop: number) => box.x + (box.width * (26 + ((390 - 68) * stop) / 6)) / 390;
  await demo.mouse.move(at(3), box.y + 40);
  await demo.mouse.down();
  await demo.mouse.move(at(5), box.y + 40, { steps: 5 });
  await mac.getByRole('timer', { name: '4h left' }).waitFor();
  await demo.mouse.move(at(2), box.y + 40, { steps: 5 });
  await demo.mouse.up();
  await mac.getByRole('timer', { name: '30m left' }).waitFor();
  await ring.press('ArrowRight');
  await mac.getByRole('timer', { name: '45m left' }).waitFor();
  await demo.close();
});

test('a local copy tells testers which account website to set', async () => {
  for (const path of ['/', '/account', '/device']) {
    await page.goto(base + path);
    assert.equal(await page.getByText('Testing on this Mac?').locator('..').locator('code').textContent(), base);
  }
});

test('a Mac gets the DMG and what to do next, a phone gets a link to send', async () => {
  const mac = await browser.newPage({ reducedMotion: 'reduce', viewport: { width: 1280, height: 860 } });
  await mac.goto(base);
  const [file] = await Promise.all([
    mac.waitForEvent('download'),
    mac.locator('.hero').getByRole('link', { name: 'Download for Mac' }).click(),
  ]);
  assert.equal(file.suggestedFilename(), 'Holdfast.dmg');
  assert.equal(createHash('sha256').update(readFileSync(await file.path())).digest('hex'), release.sha256);
  await mac.getByText('Your download has started.').waitFor();
  await mac.close();

  const phone = await browser.newPage({ isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 } });
  await phone.goto(base);
  assert.equal(await phone.getByRole('link', { name: /^Download/ }).count(), 0);
  await phone.locator('.hero').getByRole('button', { name: 'Send this page to my Mac' }).waitFor();
  await phone.close();
});
