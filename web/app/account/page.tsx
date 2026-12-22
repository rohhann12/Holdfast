import Link from 'next/link';

import { SignOut } from '../../components/AuthForm.tsx';
import { Ring, Rope } from '../../components/Rope.tsx';
import { Header, LocalMacSetup } from '../../components/Site.tsx';
import { config } from '../../lib/config.ts';
import { devicesOf } from '../../lib/devices.ts';
import { planOf } from '../../lib/entitlement.ts';
import { curve } from '../../lib/rope.ts';
import { requireUser } from '../../lib/session.ts';
import { refundDemoOrder, restorePro, signOutDevice } from '../actions.ts';

export const metadata = { title: 'Your account' };

const NOTICES: Record<string, string> = {
  bought: 'Your test purchase is confirmed. Pro is on.',
  unconfirmed: 'Your purchase isn’t confirmed yet. If you finished checkout, wait a minute, then choose Restore purchase.',
  restored: 'Purchase found. Pro is on.',
  'nothing-to-restore': 'There’s no Pro purchase on this account. If you used another email, sign in with that one.',
  'restore-failed': 'The purchase couldn’t be checked just now. Your plan hasn’t changed. Try again in a minute.',
  slow: 'That’s a lot of checks. Wait a minute, then try again.',
  refunded: 'The demo purchase is refunded. This account is on Free.',
  'device-removed': 'Signed out. A Mac can keep remote control for up to an hour.',
};

const when = new Intl.DateTimeFormat('en', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

export default async function Page({ searchParams }: PageProps<'/account'>) {
  const user = await requireUser('/account');
  const notice = NOTICES[String((await searchParams).notice)];
  const pro = planOf(user.id) === 'pro';
  const devices = devicesOf(user.id);
  const demo = config().checkout === 'demo';
  const y = (x: number) => (pro ? 60 : 24 + Math.sin((x / 1440) * Math.PI) * 60);

  return (
    <div className={`account ${pro ? 'held' : 'calm'}`}>
      <Header />
      <main>
        <div className="wrap plan-now">
          <p className="email">{user.email}</p>
          <h1>{pro ? 'Pro is on' : 'You’re on Free'}</h1>
          <p className="lead">
            {pro
              ? 'Sign in on your Mac with this account to unlock remote control, then pair your phone.'
              : 'The Mac timer is all yours. Pro lets your phone start, extend and end it.'}
          </p>
        </div>
        <svg className="bleed" viewBox="0 0 1440 120" aria-hidden="true">
          <Rope points={curve(-20, 1460, y)} width={22} color={pro ? '#fff' : 'var(--rope-rest)'} />
          {pro && <Ring x={720} y={60} r={34} />}
        </svg>
        {notice && <p role="status" className="wrap notice">{notice}</p>}
        <div className="wrap account-body">
          <section>
            <h2>Plan</h2>
            <div className="stack">
              {!pro && <Link className="button accent" href="/pro">Get Pro</Link>}
              <form action={restorePro}>
                <button className="button line small">Restore purchase</button>
              </form>
              <p className="fine">Restore checks again for a purchase made with this account.</p>
              {demo && pro && (
                <form action={refundDemoOrder} className="demo-tool">
                  <p><b>Local demo.</b> Put this account back on Free to try the locked state.</p>
                  <button className="text-button">Refund demo purchase</button>
                </form>
              )}
            </div>
          </section>
          <section>
            <h2>Signed-in devices</h2>
            {devices.length ? (
              <ul className="devices">
                {devices.map((device) => (
                  <li key={device.id}>
                    <span>
                      <b>{device.name}</b>
                      Checked {when.format(device.lastSeenAt)}
                    </span>
                    <form action={signOutDevice}>
                      <input type="hidden" name="id" value={device.id} />
                      <button className="text-button" aria-label={`Sign out ${device.name}`}>Sign out</button>
                    </form>
                  </li>
                ))}
              </ul>
            ) : (
              <p>
                No Mac is signed in. Open Holdfast in your Mac’s menu bar and choose Sign in, or{' '}
                <Link href="/">download it</Link> first.
              </p>
            )}
            <LocalMacSetup />
          </section>
        </div>
        <div className="wrap account-end">
          <SignOut />
        </div>
      </main>
    </div>
  );
}
