import { bindMac, deviceFor } from '../../../lib/devices.ts';
import { planOf, signGrant } from '../../../lib/entitlement.ts';
import { bearer, fail, json, limited } from '../../../lib/http.ts';

export async function GET(request: Request) {
  const blocked = limited(request, 'entitlement', 240);
  if (blocked) return blocked;
  const token = bearer(request);
  const device = token && deviceFor(token);
  if (!device) return fail(401, 'unauthorized');

  const macId = new URL(request.url).searchParams.get('macId');
  if (device.client === 'mac') {
    if (!macId || !/^[0-9a-f]{32}$/.test(macId)) return fail(400, 'bad_request');
    const bound = bindMac(device, macId);
    if (bound !== 'ok') return fail(bound === 'mac_mismatch' ? 403 : 409, bound);
  }

  const plan = planOf(device.userId);
  const grant = plan === 'pro' && device.client === 'mac' && macId ? signGrant(macId) : null;
  return json(200, { account: { email: device.email }, plan, mode: 'test', grant });
}
