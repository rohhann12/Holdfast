import '@fontsource-variable/sofia-sans/wght.css';
import '@fontsource/sofia-sans-extra-condensed/800.css';
import './globals.css';

import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = {
  title: { default: 'Holdfast: keep your Mac awake', template: '%s | Holdfast' },
  description: 'A free timer that stops your Mac from idling to sleep. Pro lets you start, extend and end it from your phone.',
};

export const viewport: Viewport = { themeColor: '#FFC21A' };

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
