import { headers } from 'next/headers';
import { redirect } from 'next/navigation';

import { auth } from './auth.ts';

export async function currentUser() {
  const session = await auth().api.getSession({ headers: await headers() });
  return session?.user ?? null;
}

/** Sends signed-out visitors to sign in and back again. */
export async function requireUser(next: string) {
  return (await currentUser()) ?? redirect(`/login?next=${encodeURIComponent(next)}`);
}
