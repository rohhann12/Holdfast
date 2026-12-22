'use server';

import { redirect } from 'next/navigation';

import { checkout } from '../lib/checkout.ts';
import { config } from '../lib/config.ts';
import { demoCheckout } from '../lib/demo-checkout.ts';
import { answerRequest, normalizeUserCode, removeDevice } from '../lib/devices.ts';
import { planOf } from '../lib/entitlement.ts';
import { allow } from '../lib/rate-limit.ts';
import { requireUser } from '../lib/session.ts';

const text = (form: FormData, name: string) => String(form.get(name) ?? '');

function requireDemo() {
  if (config().checkout !== 'demo') redirect('/account');
}

export async function buyPro() {
  const user = await requireUser('/pro');
  if (planOf(user.id) === 'pro') redirect('/account');
  const provider = checkout();
  if (!provider) redirect('/pro?problem=closed');
  let url: string;
  try {
    url = await provider.start(user);
  } catch (error) {
    console.error('Checkout could not start:', error);
    redirect('/pro?problem=checkout');
  }
  redirect(url);
}

export async function restorePro() {
  const user = await requireUser('/account');
  if (!allow(`restore:${user.id}`, 10)) redirect('/account?notice=slow');
  try {
    await checkout()?.sync(user.id);
  } catch (error) {
    console.error('Restore failed:', error);
    redirect('/account?notice=restore-failed');
  }
  redirect(`/account?notice=${planOf(user.id) === 'pro' ? 'restored' : 'nothing-to-restore'}`);
}

export async function approveDemoOrder(form: FormData) {
  requireDemo();
  const user = await requireUser('/pro');
  demoCheckout.approve(text(form, 'id'), user.id);
  redirect('/checkout/return');
}

export async function cancelDemoOrder(form: FormData) {
  requireDemo();
  const user = await requireUser('/pro');
  demoCheckout.cancel(text(form, 'id'), user.id);
  redirect('/pro?cancelled=1');
}

export async function refundDemoOrder() {
  requireDemo();
  const user = await requireUser('/account');
  await demoCheckout.refund(user.id);
  redirect('/account?notice=refunded');
}

export async function answerDevice(form: FormData) {
  const code = normalizeUserCode(text(form, 'code'));
  const user = await requireUser(`/device?code=${code}`);
  if (!allow(`device-code:${user.id}`, 30, 10 * 60_000)) redirect('/device?result=slow');
  const yes = text(form, 'answer') === 'allow';
  const done = answerRequest(code, user.id, yes);
  redirect(`/device?result=${done ? (yes ? 'allowed' : 'denied') : 'expired'}`);
}

export async function signOutDevice(form: FormData) {
  const user = await requireUser('/account');
  removeDevice(text(form, 'id'), user.id);
  redirect('/account?notice=device-removed');
}
