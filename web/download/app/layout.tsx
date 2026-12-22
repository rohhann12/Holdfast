import '@fontsource-variable/sofia-sans/wght.css';
import '@fontsource/sofia-sans-extra-condensed/800.css';
import '../../app/globals.css';

import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';

import { SITE_URL } from '../config.ts';

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: 'Holdfast for Mac',
  alternates: { canonical: '/' },
};

export const viewport: Viewport = { themeColor: '#FFC21A' };

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
