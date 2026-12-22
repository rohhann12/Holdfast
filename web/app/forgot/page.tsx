import { AuthForm } from '../../components/AuthForm.tsx';
import { Panel } from '../../components/Site.tsx';
import { config } from '../../lib/config.ts';

export const metadata = { title: 'Reset your password' };
export const dynamic = 'force-dynamic';

export default function Page() {
  return (
    <Panel title="Reset your password">
      <AuthForm mode="forgot" localMail={!config().mail} />
    </Panel>
  );
}
