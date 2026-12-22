import { LocalMacSetup, Panel } from '../../components/Site.tsx';
import { findRequest, normalizeUserCode } from '../../lib/devices.ts';
import { allow } from '../../lib/rate-limit.ts';
import { requireUser } from '../../lib/session.ts';
import { answerDevice } from '../actions.ts';

export const metadata = { title: 'Connect a device' };

const RESULTS: Record<string, [title: string, text: string]> = {
  allowed: ['You’re signed in', 'Go back to Holdfast. It picks this up in a few seconds.'],
  denied: ['Not connected', 'That device was not signed in to your account.'],
  expired: ['That code has expired', 'Codes last 10 minutes and work once. Start again in Holdfast.'],
  slow: ['Too many tries', 'Wait ten minutes, then start again in Holdfast.'],
};

export default async function Page({ searchParams }: PageProps<'/device'>) {
  const { code, result } = await searchParams;
  const typed = typeof code === 'string' && code ? normalizeUserCode(code) : null;
  const user = await requireUser(typed ? `/device?code=${typed}` : '/device');

  const done = RESULTS[String(result)];
  if (done) return <Panel title={done[0]} mood={result === 'allowed' ? 'held' : 'calm'}><p>{done[1]}</p></Panel>;

  if (typed && !allow(`device-code:${user.id}`, 30, 10 * 60_000)) {
    return <Panel title={RESULTS.slow[0]}><p>{RESULTS.slow[1]}</p></Panel>;
  }
  const request = typed ? findRequest(typed) : undefined;

  if (!request) {
    return (
      <Panel title="Connect a device">
        <p>Choose Sign in on the Mac, then type the code it shows.</p>
        <form className="form">
          <label>
            Code
            <input name="code" className="code-input" placeholder="ABCD-1234" autoCapitalize="characters" autoComplete="off" spellCheck={false} maxLength={9} required defaultValue={typed ?? ''} />
          </label>
          {typed && <p role="alert" className="problem">No device is waiting with that code. Check it, or start again in Holdfast.</p>}
          <button className="button solid">Continue</button>
        </form>
        <LocalMacSetup />
      </Panel>
    );
  }

  return (
    <Panel title={`Sign in on “${request.name}”?`}>
      <p className="user-code">{request.userCode}</p>
      <p>
        Allow this only if the {request.client === 'mac' ? 'Mac' : 'phone'} in front of you shows this exact code. It will
        see {user.email} and your plan. If someone sent you here, choose Deny.
      </p>
      <form className="cta" action={answerDevice}>
        <input type="hidden" name="code" value={request.userCode} />
        <button className="button solid" name="answer" value="allow">Allow</button>
        <button className="button line" name="answer" value="deny">Deny</button>
      </form>
    </Panel>
  );
}
