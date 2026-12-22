import Image from 'next/image';
import Link from 'next/link';

import { Hero } from '../components/Hero.tsx';
import { Basics, Questions } from '../components/Basics.tsx';
import { DownloadButton, SendToMac } from '../components/DownloadButton.tsx';
import { GetHoldfast, Install, PhoneApp } from '../components/MacDownload.tsx';
import { MacFooter } from '../components/MacPopover.tsx';
import { Knot, PartedRope, Ring, Rope } from '../components/Rope.tsx';
import { Header, LocalMacSetup } from '../components/Site.tsx';
import { HeroHead } from '../components/Stage.tsx';
import { Wordmark } from '../components/Wordmark.tsx';
import { proPrice } from '../lib/checkout.ts';
import { config } from '../lib/config.ts';
import { curve, type Point } from '../lib/rope.ts';
import held from '../public/screens/held.png';
import idle from '../public/screens/idle.png';
import offline from '../public/screens/offline.png';

const DMG = '/download/Holdfast.dmg';

const LENGTHS = [
  ['15 min', 'A download that’s nearly there'],
  ['30 min', 'A big upload on slow Wi‑Fi'],
  ['1 h', 'A video export'],
  ['2 h', 'A full test run'],
  ['4 h', 'A coding agent working through a list'],
  ['8 h', 'An overnight render or training run'],
];

const SCREENS = [
  { image: idle, alt: 'Holdfast phone app, session length set to one hour', title: 'Start', text: 'Slide the ring to a knot, from 15 minutes to 8 hours, and tap Keep awake.' },
  { image: held, alt: 'Holdfast phone app during a session, with time left and buttons to add time', title: 'Extend or end', text: 'See the time left. Add 15 minutes, 30 minutes or an hour, or let the Mac go.' },
  { image: offline, alt: 'Holdfast phone app saying the Mac is offline or asleep', title: 'Know when it’s gone', text: 'If your Mac stops answering, the app says so instead of showing an old timer.' },
];

const QUESTIONS = [
  ['Do I need an account?', 'Not for the Mac timer. You need one for Pro, so your Mac can check that remote control is yours.'],
  ['What passes through the internet?', 'Commands go from your phone, through Holdfast’s relay, to the app on your Mac. Phone and Mac sign every message with a key that never leaves them, so the relay can’t forge one. It can see session lengths and device names.'],
  ['Can someone else control my Mac?', 'A phone needs the QR code and the 4 digits on your Mac’s screen, and then your click on Allow. You can remove a phone in Holdfast’s Settings on the Mac at any time. Holdfast only keeps the Mac awake; it can’t run anything.'],
  ['Can I close the lid?', 'Not for now. Closing the lid puts your Mac to sleep even while the timer is running, so leave it open.'],
  ['Which Macs does it run on?', 'Macs with Apple silicon, on macOS 13 or later.'],
];

function LengthsRope() {
  const y = (x: number) => 48 + Math.sin((x / 1440) * Math.PI) * 26;
  return (
    <svg className="bleed" viewBox="0 0 1440 110" aria-hidden="true">
      <Rope points={curve(-20, 1460, y)} width={20} />
      {LENGTHS.map(([label], i) => {
        const x = 120 + i * 240;
        return <Knot key={label} x={x} y={y(x)} scale={1.6} color="var(--accent)" />;
      })}
    </svg>
  );
}

function LengthsRopeDown() {
  const x = (y: number) => 24 + Math.sin((y / 576) * Math.PI * 2) * 4;
  const points = curve(-10, 586, x).map(([y, at]): Point => [at, y]);
  return (
    <svg className="lengths-down" viewBox="0 0 48 576" aria-hidden="true">
      <Rope points={points} width={14} />
      {LENGTHS.map(([label], i) => (
        <Knot key={label} x={x(48 + i * 96)} y={48 + i * 96} angle={90} scale={1.15} color="var(--accent)" />
      ))}
    </svg>
  );
}

function PlansRope() {
  const y = (x: number) => (x < 720 ? 40 + Math.sin((x / 720) * Math.PI) * 56 : 40);
  return (
    <svg className="bleed plans-rope" viewBox="0 0 1440 120" aria-hidden="true">
      <Rope points={curve(-20, 1460, y)} width={22} color="#fff" />
      <Ring x={720} y={40} r={32} />
    </svg>
  );
}

export default async function Home() {
  const { iphoneAppUrl } = config();
  const price = await proPrice();
  const cost = `${price ? `${price}.` : 'The price isn’t set.'} Checkout is in test mode and takes no money.`;
  return (
    <>
      <Header landing={DMG} />
      <main>
        <Hero>
          <HeroHead
            title="Tell your Mac to stay up."
            then="From your phone."
            lead="Keep your Mac awake from your phone, add time when a job runs long, and let it sleep when you’re done. No more getting stuck with a Mac that dozed off. The remote is part of Pro."
          >
            <GetHoldfast href={DMG} phoneAppUrl={iphoneAppUrl} also={<Link className="button line" href="/pro">Get Pro</Link>} />
          </HeroHead>
        </Hero>

        <Basics />

        <section className="lengths">
          <div className="wrap">
            <h2>Tie it off. <span>For as long as the job takes.</span></h2>
          </div>
          <div className="lengths-rope">
            <LengthsRope />
            <LengthsRopeDown />
            <ol>
              {LENGTHS.map(([label, job]) => (
                <li key={label}>
                  <b>{label}</b>
                  {job}
                </li>
              ))}
            </ol>
          </div>
          <p className="wrap aside">The same six lengths are in your Mac’s menu bar and on your phone. You can add more while one runs.</p>
        </section>

        <section id="phone" className="remote night">
          <div className="wrap">
            <h2>Out the door? <span>Add an hour.</span></h2>
            <p className="lead">Pro puts the same timer on your phone, over Wi-Fi or mobile data. No router setup.</p>
            <ul className="screens">
              {SCREENS.map(({ image, alt, title, text }) => (
                <li key={title}>
                  <Image src={image} alt={alt} sizes="(max-width: 760px) 70vw, 340px" />
                  <h3>{title}</h3>
                  <p>{text}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="pair" className="pair">
          <div className="wrap">
            <h2>Pair once. <span>With you at the Mac.</span></h2>
            <div className="steps">
              <div className="step">
                <div className="popover pairing" role="img" aria-label="Holdfast on the Mac showing a QR code, the 4 digits 4 8 2 1 and a two-minute limit">
                  <p className="pop-title">Scan, then type the code</p>
                  <div className="qr">
                    <svg viewBox="0 0 21 21" shapeRendering="crispEdges">
                    <path d="M0 0h7v7H0zM14 0h7v7h-7zM0 14h7v7H0z" />
                    <path className="hole" d="M1 1h5v5H1zM15 1h5v5h-5zM1 15h5v5H1z" />
                    <path d="M2 2h3v3H2zM16 2h3v3h-3zM2 16h3v3H2zM8 1h2v1H8zM11 0h1v3h-1zM9 4h3v1H9zM8 6h1v2H8zM12 6h1v2h-1zM0 8h2v1H0zM4 9h3v1H4zM10 8h1v3h-1zM14 8h2v2h-2zM18 9h3v1h-3zM1 11h2v1H1zM6 11h2v2H6zM12 11h3v1h-3zM17 11h1v3h-1zM19 12h2v1h-2zM9 13h2v2H9zM13 14h2v2h-2zM16 16h2v1h-2zM19 15h1v3h-1zM8 17h3v1H8zM12 18h1v3h-1zM15 19h3v1h-3zM9 20h2v1H9zM20 20h1v1h-1z" />
                  </svg>
                  </div>
                  <div className="digits"><i>4</i><i>8</i><i>2</i><i>1</i></div>
                  <p className="pop-hint">In Holdfast on your phone, choose Pair my Mac. Expires in 1:58.</p>
                  <span className="pop-button">Cancel</span>
                  <MacFooter />
                </div>
                <div className="step-words">
                  <h3>Scan the code</h3>
                  <p>Click Holdfast in the menu bar and choose Pair phone. Point your phone at the code.</p>
                  <h3>Type the 4 digits</h3>
                  <p>They’re right under it. Both expire after two minutes.</p>
                </div>
              </div>
              <div className="step">
                <div className="popover approval" role="img" aria-label="Holdfast on the Mac asking whether to let the iPhone control it, with Deny and Allow">
                  <p className="pop-title">Let “iPhone” control this Mac?</p>
                  <p className="pop-hint">
                    It can start, extend and end sessions, and see the time left. It can’t unlock this Mac or see the
                    screen.
                  </p>
                  <div className="pop-row">
                    <span className="pop-button">Deny</span>
                    <span className="pop-button accent">Allow</span>
                  </div>
                  <MacFooter />
                </div>
                <div className="step-words">
                  <h3>Click Allow</h3>
                  <p>Nothing pairs until you say yes on the Mac itself.</p>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="limits adrift">
          <PartedRope />
          <div className="wrap limits-words">
            <h2>It can’t wake a sleeping Mac.</h2>
            <div>
              <p>
                Once your Mac is asleep, nothing you tap on the phone will reach it. If you’ll want it later, turn on
                “Stay reachable when idle” before you leave. The screen can still turn off and lock.
              </p>
              <p>Closing the lid, choosing Sleep or running out of battery ends it, whatever the timer says.</p>
            </div>
          </div>
        </section>

        <section id="plans" className="plans">
          <h2 className="sr-only">Free and Pro</h2>
          <PlansRope />
          <div className="plan free">
            <div>
              <h3>Free</h3>
              <p className="plan-line">The whole timer, in your Mac’s menu bar.</p>
              <ul>
                <li>Sessions from 15 minutes to 8 hours</li>
                <li>Add time or end early</li>
                <li>Keep the screen on too, if you like</li>
                <li>No account</li>
                <li>The phone app will be free to download</li>
              </ul>
              <DownloadButton href={DMG} />
              <p className="fine on-phone">Open this page on your Mac to download it.</p>
              <LocalMacSetup />
            </div>
          </div>
          <div className="plan pro">
            <div>
              <h3>Pro</h3>
              <p className="plan-line">The same timer, from your phone.</p>
              <ul>
                <li>Start a session, up to 8 hours</li>
                <li>Add time or end it from anywhere online</li>
                <li>See whether the Mac is awake, and for how long</li>
                <li>Keep the Mac reachable with its screen off and locked</li>
                <li>Up to 8 phones per Mac</li>
              </ul>
              <Link className="button solid" href="/pro">Get Pro</Link>
              <p className="fine">
                {cost}
              </p>
            </div>
          </div>
        </section>

        <Install href={DMG} />

        <PhoneApp phoneAppUrl={iphoneAppUrl}>
          <p className="lead">
            The Mac app does the holding. The phone app is the remote, from the sofa or the train, once your account has Pro. The phone app itself is free.
          </p>
        </PhoneApp>

        <Questions items={[...QUESTIONS, ['What does Pro cost?', cost]]} />
      </main>

      <footer className="held">
        <Wordmark />
        <div className="wrap foot">
          <DownloadButton href={DMG} />
          <SendToMac />
          <nav aria-label="Footer">
            <Link href="/pro">Get Pro</Link>
            <Link href="/account">Your account</Link>
            <Link href="/device">Connect a Mac</Link>
            <Link href="/terms">Terms</Link>
            <Link href="/privacy">Privacy</Link>
            <Link href="/refunds">Refunds</Link>
          </nav>
        </div>
      </footer>
    </>
  );
}
