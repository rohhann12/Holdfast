import type { Metadata } from 'next';

import { LEGAL } from '../../config.ts';
import { Page } from '../../Page.tsx';

export const metadata: Metadata = {
  title: 'Privacy | Holdfast',
  description: 'What the free Holdfast timer and this website do with your information.',
  alternates: { canonical: '/privacy' },
};

export default function Privacy() {
  const email = <a href={`mailto:${LEGAL.email}`}>{LEGAL.email}</a>;
  return (
    <Page title="Privacy">
      <p className="fine">Last updated {LEGAL.updated}</p>
      <p>
        The free Holdfast timer sends us nothing. This website has no cookies, analytics or ads.
      </p>
      <p>
        This page covers that timer and this website. {LEGAL.name} makes Holdfast and is responsible for both. Questions go
        to {email}.
      </p>

      <h2>The timer on your Mac</h2>
      <p>It needs no account and doesn’t connect to the internet. It keeps no record of your sessions. What it saves stays on your Mac:</p>
      <ul>
        <li>A random ID, made the first time you open it. It’s there for phone control, which this version doesn’t have.</li>
        <li>Where its icon sits in your menu bar.</li>
        <li>Whether it opens at login, if you turn that on.</li>
      </ul>
      <p>
        To clear the ID after removing the app, open Finder, choose Go &gt; Go to Folder, enter{' '}
        <b>~/Library/Application Support</b> and delete the Holdfast folder.
      </p>
      <p>macOS may check a new app with Apple when you first open it. That’s between your Mac and Apple.</p>

      <h2>This website</h2>
      <p>
        Cloudflare hosts it. When you open a page or download the app, Cloudflare receives your IP address, your browser’s
        details and what you asked for, and uses them to deliver and protect the site. If a page fails to load, your browser
        may send Cloudflare an error report. Its servers are in many countries, so this can happen outside yours.{' '}
        <a href="https://www.cloudflare.com/privacypolicy/">Cloudflare’s privacy policy</a> has the details.
      </p>
      <p>We don’t keep visitor logs. The most we see is totals, such as how many requests the site had.</p>

      <h2>If you write to us</h2>
      <p>
        We get your email address and whatever you send, and use them to answer you. We don’t sell them. You can ask us what
        we hold about you, or ask us to correct or delete it, at {email}. You can also complain to the data protection
        authority where you live.
      </p>

      <h2>Changes</h2>
      <p>If any of this changes, we’ll update this page and the date at the top.</p>
    </Page>
  );
}
