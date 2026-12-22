import { notFound, redirect } from 'next/navigation';

import { config } from '../../../../lib/config.ts';
import { demoCheckout } from '../../../../lib/demo-checkout.ts';
import { requireUser } from '../../../../lib/session.ts';
import { approveDemoOrder, cancelDemoOrder } from '../../../actions.ts';

export const metadata = { title: 'Demo checkout' };

export default async function Page({ params }: PageProps<'/checkout/demo/[id]'>) {
  if (config().checkout !== 'demo') notFound();
  const user = await requireUser('/pro');
  const { id } = await params;
  const order = demoCheckout.find(id, user.id);
  if (!order) notFound();
  if (order.status !== 'open') redirect('/checkout/return');

  return (
    <main className="demo-checkout">
      <div>
        <p className="tape">Local demo</p>
        <h1>This stands in for the payment page</h1>
        <p>
          No payment provider is connected on this computer. There’s no card to enter and nothing is charged. Completing
          it records a demo purchase for {user.email} on this server.
        </p>
        <form>
          <input type="hidden" name="id" value={order.id} />
          <button className="button solid" formAction={approveDemoOrder}>Complete demo purchase</button>
          <button className="button line" formAction={cancelDemoOrder}>Cancel</button>
        </form>
      </div>
    </main>
  );
}
