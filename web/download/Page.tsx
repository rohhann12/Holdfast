import type { ReactNode } from 'react';

import { Mark } from '../components/Mark.tsx';
import { Wordmark } from '../components/Wordmark.tsx';

/** The foot of every public page. `children` are the page's own buttons. */
export function Footer({ children }: { children: ReactNode }) {
  return (
    <footer className="held">
      <Wordmark />
      <div className="wrap foot">
        {children}
        <nav aria-label="Footer">
          <a href="/privacy">Privacy</a>
          <a href="/terms">Terms</a>
        </nav>
      </div>
    </footer>
  );
}

/** The frame of every public page after the download page. */
export function Page({ title, children }: { title: string; children: ReactNode }) {
  return (
    <>
      <div className="panel-page calm">
        <header className="site-header">
          <a href="/" className="brand">
            <Mark />
            Holdfast
          </a>
        </header>
        <main className="panel legal">
          <h1>{title}</h1>
          {children}
        </main>
      </div>
      <Footer>
        <a className="button solid" href="/">Get Holdfast for Mac</a>
      </Footer>
    </>
  );
}
