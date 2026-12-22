import Link from 'next/link';

import { AuthForm } from '../../components/AuthForm.tsx';
import { Panel } from '../../components/Site.tsx';

export const metadata = { title: 'Choose a new password' };

export default async function Page({ searchParams }: PageProps<'/reset'>) {
  const { token } = await searchParams;
  return (
    <Panel title="Choose a new password">
      {typeof token === 'string' ? (
        <AuthForm mode="reset" token={token} />
      ) : (
        <p className="notice">
          This link has expired or was already used. <Link href="/forgot">Get a new one.</Link>
        </p>
      )}
    </Panel>
  );
}
