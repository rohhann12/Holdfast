import '@fontsource-variable/sofia-sans/wght.css';
import '@fontsource/sofia-sans-extra-condensed/800.css';
import './globals.css';

import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = {
  title: { default: 'Holdfast: tell your Mac to stay up, from your phone', template: '%s | Holdfast' },
  description: 'Keep your Mac awake from your phone, add time, and let it sleep when you’re done. The Mac timer is free. The remote is part of Pro.',
};

export const viewport: Viewport = { themeColor: '#FFC21A' };

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
