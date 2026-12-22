import Link from 'next/link';
import type { ReactNode } from 'react';

import { Header } from './Site.tsx';

type Props = { title: string; decide: string[]; children: ReactNode };

/** A legal page that nobody has approved. The [brackets] and the list are what's left to settle. */
export function Draft({ title, decide, children }: Props) {
  return (
    <div className="panel-page calm">
      <Header />
      <main className="panel legal">
        <h1>{title}</h1>
        <aside className="notice">
          <p>Draft for Rohan to review. Not in force, and not legal advice.</p>
          <p>Still to decide:</p>
          <ul>
            {decide.map((choice) => (
              <li key={choice}>{choice}</li>
            ))}
          </ul>
        </aside>
        {children}
        <nav className="links" aria-label="Legal">
          <Link href="/terms">Terms</Link>
          <Link href="/privacy">Privacy</Link>
          <Link href="/refunds">Refunds</Link>
        </nav>
      </main>
    </div>
  );
}
