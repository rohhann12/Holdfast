import Link from 'next/link';

import { Draft } from '../../components/Draft.tsx';

export const metadata = { title: 'Terms (draft)', robots: { index: false } };

const DECIDE = [
  'Who sells Holdfast: your name or a company, with an address and a support email.',
  'Pro’s price, and whether it’s bought once or by subscription. This draft says once.',
  'What “once” covers: every future version, or updates for a set time.',
  'How many Macs one account covers. The software allows 5 Macs, with 8 phones each.',
  'What happens to Pro buyers if you shut the relay down. This draft promises 60 days’ notice.',
  'The limit on what you can owe someone, and which country’s law applies. Get a lawyer’s view on both.',
];

export default function Page() {
  return (
    <Draft title="Terms" decide={DECIDE}>
      <p>Holdfast is made by [name], [address]. By using Holdfast you agree to these terms. Questions go to [support email].</p>

      <h2>What Holdfast does</h2>
      <p>
        Holdfast stops your Mac from going to sleep when it’s idle, for a time you choose. The timer on the Mac is free and
        needs no account. Pro adds control of that timer from your phone.
      </p>

      <h2>What it can’t do</h2>
      <p>
        Closing the lid, choosing Sleep, shutting down or running out of battery ends a session. Holdfast can’t wake a
        sleeping Mac. Phone control needs the Mac and the phone to be online, and our relay to be working. Don’t rely on
        Holdfast where a Mac going to sleep could cause harm or serious loss.
      </p>

      <h2>Your account</h2>
      <p>
        You need an account for Pro. Keep your password to yourself, and give us an email address you can read. Anyone you
        allow on your Mac can start, extend and end sessions, so remove phones you no longer use.
      </p>

      <h2>Buying Pro</h2>
      <p>
        Pro is a one-time purchase for your own account, on up to [5] Macs. Dodo Payments sells it to you on our behalf as
        the merchant of record. They take the payment, add any tax and send the receipt, and their terms apply to the
        payment. You see the full price before you pay. Refunds are covered in our <Link href="/refunds">refund policy</Link>.
      </p>

      <h2>Fair use</h2>
      <p>
        Don’t resell Pro, share one account between people, control a Mac without its owner’s permission, or try to break or
        overload the service. If you do, we may close your account. We’ll tell you why unless the law stops us.
      </p>

      <h2>Changes</h2>
      <p>
        We may change Holdfast or these terms. If a change makes things worse for you, we’ll email you at least [30] days
        ahead. If we close the relay that Pro needs, we’ll give at least [60] days’ notice and say what happens to recent
        purchases.
      </p>

      <h2>If something goes wrong</h2>
      <p>
        We provide Holdfast as it is, and can’t promise it will never fail. As far as the law allows, the most we owe you is
        [what you paid for Pro in the last 12 months]. Nothing here takes away rights the law gives you as a consumer.
      </p>

      <h2>Law</h2>
      <p>These terms follow the law of [country or state]. Disputes go to the courts of [place].</p>
      <p className="fine">Last changed: [date]</p>
    </Draft>
  );
}
