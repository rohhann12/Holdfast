import { Draft } from '../../components/Draft.tsx';

export const metadata = { title: 'Privacy (draft)', robots: { index: false } };

const DECIDE = [
  'Who is responsible for the data: your name or a company, with an address and a contact email.',
  'Where the website, its database and the relay will run. None of them are hosted yet.',
  'How long to keep a closed account and server logs. This draft says 30 days for both.',
  'Account deletion: there’s no delete button yet, so this draft has people email you.',
  'Which countries you’ll sell in. The EU, UK, India and California each need specific wording.',
  'Check this page against the relay and phone app before launch. It describes them as they’re built today.',
];

export default function Page() {
  return (
    <Draft title="Privacy" decide={DECIDE}>
      <p>[Name], [address], runs Holdfast and is responsible for the information described here. Write to [privacy email].</p>

      <h2>The free Mac timer</h2>
      <p>The free timer needs no account. It runs on your Mac and doesn’t send us anything.</p>

      <h2>If you make an account</h2>
      <ul>
        <li>Your email address, and your password in a scrambled form we can’t read.</li>
        <li>For each sign-in, the time, the IP address and the browser.</li>
        <li>The name of each Mac you sign in on, an ID Holdfast makes for it, and when it last checked in.</li>
        <li>Whether you have Pro, and Dodo’s reference for the payment.</li>
      </ul>
      <p>We use these to sign you in, unlock Pro and keep accounts safe.</p>

      <h2>If you control a Mac from your phone</h2>
      <p>
        Commands travel from your phone to your Mac through our relay. It can see the names of your devices, session lengths
        and when they’re online. It can’t see your screen or files. Phone and Mac sign each message, so the relay can’t make
        one up.
      </p>

      <h2>Payments</h2>
      <p>
        Dodo Payments sells Pro and handles your card and billing details under its own privacy policy. We send it your email
        address and an account ID, and get back a payment reference and any refund. We never receive your card number.
      </p>

      <h2>Who else handles it</h2>
      <ul>
        <li>Dodo Payments, for payments.</li>
        <li>Resend, to send password and confirmation emails.</li>
        <li>Cloudflare, for the download page and the relay. It sees your IP address when you connect.</li>
        <li>[Website and database host.]</li>
      </ul>
      <p>We don’t sell your information, show ads or use analytics. The only cookies keep you signed in.</p>

      <h2>How long we keep it</h2>
      <p>
        We keep account details while your account is open, and delete them within [30] days of you closing it. Server logs
        are kept for [30] days. Dodo keeps payment records for as long as tax law requires.
      </p>

      <h2>Your choices</h2>
      <p>
        Email [privacy email] to see, correct, export or delete your information. We’ll answer within [30] days. You can also
        complain to the data protection authority where you live.
      </p>
      <p className="fine">Last changed: [date]</p>
    </Draft>
  );
}
