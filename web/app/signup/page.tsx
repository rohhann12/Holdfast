import { redirect } from 'next/navigation';

import { AuthForm } from '../../components/AuthForm.tsx';
import { Panel } from '../../components/Site.tsx';
import { nextPath } from '../../lib/next-path.ts';
import { currentUser } from '../../lib/session.ts';

export const metadata = { title: 'Create your account' };

export default async function Page({ searchParams }: PageProps<'/signup'>) {
  const next = nextPath((await searchParams).next);
  if (await currentUser()) redirect(next);
  return (
    <Panel title="Create your account">
      <AuthForm mode="signup" next={next} />
    </Panel>
  );
}
