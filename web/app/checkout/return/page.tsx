import { redirect } from 'next/navigation';

import { checkout } from '../../../lib/checkout.ts';
import { planOf } from '../../../lib/entitlement.ts';
import { requireUser } from '../../../lib/session.ts';

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** Arriving here proves nothing. A payment's webhook can land a moment after the buyer does, so it gets a few seconds. */
export default async function Page({ searchParams }: PageProps<'/checkout/return'>) {
  const user = await requireUser('/checkout/return');
  if ((await searchParams).status === 'succeeded') {
    for (let i = 0; i < 12 && planOf(user.id) !== 'pro'; i++) await pause(500);
  }
  try {
    await checkout()?.sync(user.id);
  } catch (error) {
    console.error('Purchase could not be confirmed:', error);
  }
  redirect(`/account?notice=${planOf(user.id) === 'pro' ? 'bought' : 'unconfirmed'}`);
}
