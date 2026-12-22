import { config } from '../../../../lib/config.ts';
import { startDevice } from '../../../../lib/devices.ts';
import { fail, json, limited, readObject } from '../../../../lib/http.ts';

export async function POST(request: Request) {
  const blocked = limited(request, 'device-start', 20);
  if (blocked) return blocked;
  const body = await readObject(request);
  const client = body?.client;
  const name = typeof body?.deviceName === 'string' ? body.deviceName.replace(/\p{C}/gu, '').trim().slice(0, 40) : '';
  if ((client !== 'mac' && client !== 'phone') || !name) return fail(400, 'bad_request');

  const { deviceCode, userCode, expiresIn } = startDevice(client, name);
  const verifyUrl = `${config().baseUrl}/device?code=${userCode}`;
  return json(200, { deviceCode, userCode, verifyUrl, interval: 2, expiresIn });
}
