'use client';

import { useState } from 'react';

type Props = { href: string; label?: string; small?: boolean };

/** Starts the download, then takes the visitor to what to do with it. */
export function DownloadButton({ href, label = 'Download for Mac', small }: Props) {
  const next = () => {
    const title = document.getElementById('install');
    document.documentElement.dataset.downloaded = '';
    title?.scrollIntoView();
    title?.focus({ preventScroll: true });
  };
  return (
    <a className={`button solid on-mac ${small ? 'small' : ''}`} href={href} download="Holdfast.dmg" onClick={next}>
      {label}
    </a>
  );
}

/** For people reading on a phone, where a Mac app is no use. */
export function SendToMac({ label = 'Send this page to my Mac', small }: { label?: string; small?: boolean }) {
  const [done, setDone] = useState('');
  async function send() {
    const url = location.origin + location.pathname;
    try {
      if (navigator.share) await navigator.share({ title: 'Holdfast: tell your Mac to stay up, from your phone', url });
      else {
        await navigator.clipboard.writeText(url);
        setDone('Link copied');
      }
    } catch (error) {
      if ((error as Error).name !== 'AbortError') setDone('Open this page on your Mac');
    }
  }
  return (
    <button type="button" className={`button solid on-phone ${small ? 'small' : ''}`} onClick={send} aria-live="polite">
      {done || label}
    </button>
  );
}
