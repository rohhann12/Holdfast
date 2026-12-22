import { claimDevice } from '../../../../lib/devices.ts';
import { fail, json, limited, readObject } from '../../../../lib/http.ts';

export async function POST(request: Request) {
  const blocked = limited(request, 'device-token', 120);
  if (blocked) return blocked;
  const body = await readObject(request);
  if (typeof body?.deviceCode !== 'string') return fail(400, 'bad_request');

  const claim = claimDevice(body.deviceCode);
  switch (claim.state) {
    case 'pending':
      return fail(202, 'authorization_pending');
    case 'denied':
      return fail(403, 'denied');
    case 'expired':
      return fail(410, 'expired');
    case 'ready':
      return json(200, { accessToken: claim.accessToken });
  }
}
