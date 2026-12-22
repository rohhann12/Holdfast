import { Draft } from '../../components/Draft.tsx';

export const metadata = { title: 'Refunds (draft)', robots: { index: false } };

const DECIDE = [
  'How long people have to ask. This draft gives 14 days for any reason. No refunds, or 30 days, are the alternatives.',
  'Whether Pro failing to work on someone’s Mac is refundable after that. This draft says yes, for 60 days.',
  'The support email for refund requests, and how fast you’ll answer.',
  'If Pro becomes a subscription, this page needs rules for cancelling and for part-used months.',
];

export default function Page() {
  return (
    <Draft title="Refunds" decide={DECIDE}>
      <h2>Changed your mind?</h2>
      <p>Ask within [14] days of buying Pro and we’ll refund all of it. You don’t have to give a reason.</p>

      <h2>Doesn’t work?</h2>
      <p>
        If phone control won’t work on your Mac and we can’t fix it, ask within [60] days of buying and we’ll refund all of
        it.
      </p>

      <h2>How to ask</h2>
      <p>
        Email [support email] from the address on your account. We’ll answer within [3] working days. Dodo Payments sends the
        money back to the way you paid, and your bank can take several days to show it.
      </p>

      <h2>What happens to Pro</h2>
      <p>
        Your account goes back to Free once the refund goes through. A signed-in Mac can keep phone control for up to an hour
        after that. The timer on your Mac stays free.
      </p>
      <p>These rules are on top of any refund rights the law gives you.</p>
      <p className="fine">Last changed: [date]</p>
    </Draft>
  );
}
