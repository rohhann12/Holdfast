import { deviceFor, removeDevice } from '../../../../lib/devices.ts';
import { bearer, fail, json } from '../../../../lib/http.ts';

export async function POST(request: Request) {
  const token = bearer(request);
  const device = token && deviceFor(token);
  if (!device) return fail(401, 'unauthorized');
  removeDevice(device.id, device.userId);
  return json(200, {});
}
