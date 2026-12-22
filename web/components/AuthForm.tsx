'use client';

import { createAuthClient } from 'better-auth/react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, useState } from 'react';

const client = createAuthClient();

type Mode = 'login' | 'signup' | 'forgot' | 'reset';
type Props = { mode: Mode; next?: string; token?: string; localMail?: boolean };

const LABEL: Record<Mode, string> = {
  login: 'Sign in',
  signup: 'Create account',
  forgot: 'Send reset link',
  reset: 'Save password',
};

export function AuthForm({ mode, next = '/account', token = '', localMail }: Props) {
  const router = useRouter();
  const [problem, setProblem] = useState('');
  const [sent, setSent] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get('email') ?? '').trim();
    const password = String(form.get('password') ?? '');
    setBusy(true);
    setProblem('');
    try {
      const { data, error } = await {
        login: () => client.signIn.email({ email, password, callbackURL: next }),
        signup: () => client.signUp.email({ email, password, name: email.split('@')[0], callbackURL: next }),
        forgot: () => client.requestPasswordReset({ email, redirectTo: '/reset' }),
        reset: () => client.resetPassword({ newPassword: password, token }),
      }[mode]();
      if (error) {
        if (error.code === 'EMAIL_NOT_VERIFIED') setSent('Confirm your email first. We’ve sent you a new link.');
        else if (error.status === 429) setProblem('Too many tries. Wait a minute, then try again.');
        else setProblem(error.message || 'That didn’t work. Try again.');
        return;
      }
      if (mode === 'forgot') {
        setSent(
          localMail
            ? 'If that account exists, its reset link is now in .data/outbox. This local copy doesn’t send email.'
            : 'If that account exists, a reset link is on its way.',
        );
      } else if (mode === 'reset') {
        router.push('/login');
      } else if (mode === 'signup' && data && 'token' in data && !data.token) {
        setSent('Check your email for a link to confirm your address.');
      } else {
        location.assign(next);
      }
    } catch {
      setProblem('Holdfast didn’t answer. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  if (sent) return <p role="status" className="notice">{sent}</p>;

  const query = next === '/account' ? '' : `?next=${encodeURIComponent(next)}`;
  return (
    <>
      <form className="form" method="post" onSubmit={submit}>
        {mode !== 'reset' && (
          <label>
            Email
            <input name="email" type="email" autoComplete="email" required />
          </label>
        )}
        {mode !== 'forgot' && (
          <label>
            {mode === 'reset' ? 'New password' : 'Password'}
            <input
              name="password"
              type="password"
              required
              minLength={mode === 'login' ? undefined : 10}
              aria-describedby={mode === 'login' ? undefined : 'password-hint'}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            />
            {mode !== 'login' && <small id="password-hint">At least 10 characters</small>}
          </label>
        )}
        {problem && <p role="alert" className="problem">{problem}</p>}
        <button className="button solid" disabled={busy}>{busy ? 'One moment…' : LABEL[mode]}</button>
      </form>
      {mode === 'login' && (
        <p className="links">
          <Link href={`/signup${query}`}>Create an account</Link>
          <Link href="/forgot">Forgot your password?</Link>
        </p>
      )}
      {mode === 'signup' && (
        <p className="links">
          <Link href={`/login${query}`}>I already have an account</Link>
        </p>
      )}
    </>
  );
}

export function SignOut() {
  return (
    <button type="button" className="text-button" onClick={() => void client.signOut().finally(() => location.assign('/'))}>
      Sign out
    </button>
  );
}
