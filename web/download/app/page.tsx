import { Basics, LastWord, Questions } from '../../components/Basics.tsx';
import { DownloadButton, SendToMac } from '../../components/DownloadButton.tsx';
import { GetHoldfast, Install, PhoneApp } from '../../components/MacDownload.tsx';
import { MacHero } from '../../components/MacHero.tsx';
import { Mark } from '../../components/Mark.tsx';
import { HeroHead } from '../../components/Stage.tsx';
import { Wordmark } from '../../components/Wordmark.tsx';
import { PHONE_APP_URL } from '../config.ts';

const DMG = '/Holdfast.dmg';

const QUESTIONS = [
  ['Is it free?', 'Yes. The timer on your Mac is free, and there’s nothing to sign up for.'],
  ['Which Macs does it run on?', 'Macs with Apple silicon, on macOS 13 or later. It doesn’t run on Intel Macs.'],
  ['Why does macOS block it?', 'Apple checks apps from known developers before macOS opens them without a warning. That’s called notarizing, and this build hasn’t been through it yet. You can allow it yourself with Open Anyway.'],
  ['Can I control it from my phone?', 'Not yet. We’re testing an iPhone app, and phone control isn’t in this Mac version.'],
  ['Does it need the internet?', 'No. The timer runs on your Mac alone.'],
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
          <a href="#phone-app" className="wide-link">Phone app</a>
          <DownloadButton href={DMG} label="Download" small />
          <SendToMac label="Send to Mac" small />
        </nav>
      </header>
      <main id="top">
        <MacHero>
          <HeroHead
            title="Keep your Mac awake."
            then="Then let it sleep."
            lead="Pick a time in your menu bar, from 15 minutes to 8 hours. Your Mac won’t idle to sleep until it’s up."
          >
            <GetHoldfast href={DMG} phoneAppUrl={PHONE_APP_URL} facts={['Free', 'No account']} />
          </HeroHead>
        </MacHero>
        <Basics />
        <LastWord />
        <Install href={DMG} />
        <PhoneApp phoneAppUrl={PHONE_APP_URL}>
          <p className="lead">
            We’re testing an app that starts, extends and ends the same timer from your phone. This Mac version doesn’t have
            phone control yet, so for now the timer works on the Mac only.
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
