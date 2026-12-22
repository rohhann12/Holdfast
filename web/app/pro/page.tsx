import Link from 'next/link';
import { redirect } from 'next/navigation';

import { Panel } from '../../components/Site.tsx';
import { proPrice } from '../../lib/checkout.ts';
import { config } from '../../lib/config.ts';
import { planOf } from '../../lib/entitlement.ts';
import { currentUser } from '../../lib/session.ts';
import { buyPro } from '../actions.ts';

export const metadata = { title: 'Get Pro' };

const PROBLEMS: Record<string, string> = {
  checkout: 'Checkout didn’t open. Nothing was bought. Try again in a minute.',
  closed: 'Pro isn’t on sale on this site yet.',
};

export default async function Page({ searchParams }: PageProps<'/pro'>) {
  const { cancelled, problem } = await searchParams;
  const user = await currentUser();
  if (user && planOf(user.id) === 'pro') redirect('/account');
  const { checkout } = config();
  const price = await proPrice();
  const message = checkout === 'off' ? PROBLEMS.closed : PROBLEMS[String(problem)];

  return (
    <Panel title="Your Mac’s timer, from your phone" mood="held">
      {cancelled && <p role="status" className="notice">You cancelled. Nothing was bought.</p>}
      {message && <p role="alert" className="notice">{message}</p>}
      <ul className="ticks">
        <li>Start, extend and end sessions from your phone</li>
        <li>See whether the Mac is awake, and for how long</li>
        <li>Keep the Mac reachable with its screen off and locked</li>
      </ul>
      <p>
        Your Mac has to be awake and online to hear your phone. Pro can’t wake a sleeping Mac.
      </p>
      {checkout !== 'off' &&
        (user ? (
          <form action={buyPro}>
            <button className="button solid">Continue to test checkout</button>
          </form>
        ) : (
          <div className="cta">
            <Link className="button solid" href="/signup?next=/pro">Create an account</Link>
            <Link className="button line" href="/login?next=/pro">Sign in</Link>
          </div>
        ))}
      <p className="fine">
        {price ? `${price}. ` : 'The price isn’t set. '}This checkout is a test and takes no money{user ? `. Pro will be added to ${user.email}` : ''}.
      </p>
    </Panel>
  );
}
