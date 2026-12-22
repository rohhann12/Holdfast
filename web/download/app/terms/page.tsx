import type { Metadata } from 'next';

import { LEGAL } from '../../config.ts';
import { Page } from '../../Page.tsx';

export const metadata: Metadata = {
  title: 'Terms | Holdfast',
  description: 'The terms for the free Holdfast timer and this website.',
  alternates: { canonical: '/terms' },
};

export default function Terms() {
  return (
    <Page title="Terms">
      <p className="fine">Last updated {LEGAL.updated}</p>
      <p>
        These terms cover the free Holdfast timer for Mac and this website. {LEGAL.name} makes both. By downloading or using
        Holdfast, you agree to these terms. Questions go to <a href={`mailto:${LEGAL.email}`}>{LEGAL.email}</a>.
      </p>

      <h2>What you can do</h2>
      <p>
        The timer is free, at home or at work, on any Mac you own or have permission to use. Please don’t sell it, pass off a
        changed copy as ours, or use it to break the law.
      </p>

      <h2>What Holdfast can’t do</h2>
      <p>
        It stops your Mac going to sleep when it’s idle, for a time you choose. Closing the lid, choosing Sleep, shutting
        down or running out of battery still ends that. Don’t rely on it where a Mac going to sleep could cause harm or
        serious loss.
      </p>

      <h2>If something goes wrong</h2>
      <p>
        Holdfast is provided as it is. We can’t promise it will always work or suit what you need. As far as the law allows,
        we aren’t responsible for losses that come from using it or not being able to use it, such as lost work. Nothing here
        takes away rights the law gives you.
      </p>

      <h2>Changes</h2>
      <p>
        We may change the app, this website or these terms, or stop offering them. New terms appear here with a new date.
      </p>

      <h2>Law</h2>
      <p>
        These terms follow the law of {LEGAL.law}. If you’re a consumer, you also keep the protections of the law where you
        live.
      </p>
      <p>How we handle information is on the <a href="/privacy">Privacy page</a>.</p>
    </Page>
  );
}
