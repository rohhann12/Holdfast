import { redirect } from 'next/navigation';

import { AuthForm } from '../../components/AuthForm.tsx';
import { Panel } from '../../components/Site.tsx';
import { nextPath } from '../../lib/next-path.ts';
import { currentUser } from '../../lib/session.ts';

export const metadata = { title: 'Sign in' };

export default async function Page({ searchParams }: PageProps<'/login'>) {
  const next = nextPath((await searchParams).next);
  if (await currentUser()) redirect(next);
  return (
    <Panel title="Sign in">
      <AuthForm mode="login" next={next} />
    </Panel>
  );
}
