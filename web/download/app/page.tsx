import type { Metadata } from 'next';

import { Basics, LastWord, Questions } from '../../components/Basics.tsx';
import { DownloadButton, SendToMac } from '../../components/DownloadButton.tsx';
import { Hero } from '../../components/Hero.tsx';
import { GetHoldfast, Install, PhoneApp } from '../../components/MacDownload.tsx';
import { Mark } from '../../components/Mark.tsx';
import { HeroHead } from '../../components/Stage.tsx';
import { Wordmark } from '../../components/Wordmark.tsx';
import { PHONE_APP_URL, SITE_URL } from '../config.ts';

const DMG = '/Holdfast.dmg';

const title = 'Holdfast: tell your Mac to stay up, from your phone';
const description =
  'Keep your Mac awake from your phone, add time, and let it sleep when you’re done. The phone remote is in testing. Today’s download is the free Mac timer.';

export const metadata: Metadata = { title, description, openGraph: { title, description, url: SITE_URL, siteName: 'Holdfast', type: 'website' } };

const QUESTIONS = [
  ['Is it free?', 'The timer you can download today is free, and there’s nothing to sign up for.'],
  ['Which Macs does it run on?', 'Macs with Apple silicon, on macOS 13 or later. It doesn’t run on Intel Macs.'],
  ['Why does macOS block it?', 'Apple checks apps from known developers before macOS opens them without a warning. That’s called notarizing, and this build hasn’t been through it yet. You can allow it yourself with Open Anyway.'],
  ['Can I control it from my phone?', 'Not yet. We’re testing the remote on iPhone, and phone control isn’t in today’s Mac download.'],
  ['Can I close the lid?', 'Not for now. Closing the lid puts your Mac to sleep even while the timer is running, so leave it open.'],
  ['Can it wake a Mac that’s asleep?', 'No, and the remote won’t either. Holdfast keeps an awake Mac from idling to sleep, so start a session before you walk away.'],
  ['Does it need the internet?', 'Today’s timer doesn’t. It runs on your Mac alone.'],
  ['How do I remove it?', 'Click the ring, choose Quit Holdfast, then drag Holdfast from Applications to the Trash.'],
];

export default function Download() {
  return (
    <>
      <header className="site-header">
        <a href="#top" className="brand">
          <Mark />
          Holdfast
        </a>
        <nav aria-label="Main">
          <a href="#timer" className="wide-link">The timer</a>
          <a href="#install" className="wide-link">Install</a>
          <a href="#phone-app" className="wide-link">Phone remote</a>
          <DownloadButton href={DMG} label="Download" small />
          <SendToMac label="Send to Mac" small />
        </nav>
      </header>
      <main id="top">
        <Hero>
          <HeroHead
            title="Tell your Mac to stay up."
            then="From your phone."
            lead="Keep your Mac awake from your phone, add time when a job runs long, and let it sleep when you’re done. No more getting stuck with a Mac that dozed off."
          >
            <GetHoldfast href={DMG} phoneAppUrl={PHONE_APP_URL} />
          </HeroHead>
        </Hero>
        <Basics />
        <LastWord />
        <Install href={DMG} />
        <PhoneApp phoneAppUrl={PHONE_APP_URL}>
          <p className="lead">
            Start the timer from your phone, change when it ends, or let your Mac go, while the Mac is awake and online. It
            can’t reach a Mac that’s already asleep. Today’s download doesn’t have phone control yet, so for now you set the
            timer on the Mac itself.
          </p>
        </PhoneApp>
        <Questions items={QUESTIONS} />
      </main>
      <footer className="held">
        <Wordmark />
        <div className="wrap foot">
          <DownloadButton href={DMG} />
          <SendToMac />
        </div>
      </footer>
    </>
  );
}
