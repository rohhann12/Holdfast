import Link from 'next/link';
import type { ReactNode } from 'react';

import { config } from '../lib/config.ts';
import { currentUser } from '../lib/session.ts';
import { DownloadButton, SendToMac } from './DownloadButton.tsx';
import { Mark } from './Mark.tsx';

/** `landing` is the Mac download, which only the landing page has in its bar. */
export async function Header({ landing }: { landing?: string }) {
  const user = await currentUser();
  return (
    <header className="site-header">
      <Link href="/" className="brand">
        <Mark />
        Holdfast
      </Link>
      <nav aria-label="Main">
        {landing && (
          <>
            <a href="#phone" className="wide-link">From your phone</a>
            <a href="#plans" className="wide-link">Free and Pro</a>
          </>
        )}
        <Link href={user ? '/account' : '/login'}>{user ? 'Account' : 'Sign in'}</Link>
        {landing && (
          <>
            <DownloadButton href={landing} label="Download" small />
            <SendToMac label="Send to Mac" small />
          </>
        )}
      </nav>
    </header>
  );
}

type PanelProps = { title: string; children: ReactNode; mood?: 'calm' | 'held' | 'adrift' };

/** The frame of every page after the landing page. */
export function Panel({ title, children, mood = 'calm' }: PanelProps) {
  return (
    <div className={`panel-page ${mood}`}>
      <Header />
      <main className="panel">
        <h1>{title}</h1>
        {children}
      </main>
    </div>
  );
}

/** Only on a local copy: the public DMG has no sign-in, and the test build has to be told where this server is. */
export function LocalMacSetup() {
  const { local, baseUrl } = config();
  if (!local) return null;
  return (
    <div className="demo-tool">
      <p>
        <b>Testing on this Mac?</b> The public download has no sign-in or phone control yet, so use the{' '}
        <a href="/download/Holdfast-mac.zip" download>test build</a>. Before you sign in, open Settings… in it. Under
        Advanced, set Account website to <code>{baseUrl}</code> and choose Save. This only works on the Mac running this site.
      </p>
    </div>
  );
}
