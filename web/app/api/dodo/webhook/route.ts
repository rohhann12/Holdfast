import { config } from '../../../../lib/config.ts';
import { dodoCheckout } from '../../../../lib/dodo.ts';
import { fail, json } from '../../../../lib/http.ts';

export async function POST(request: Request) {
  if (config().checkout !== 'dodo') return fail(404, 'not_found');
  const accepted = dodoCheckout().webhook(await request.text(), Object.fromEntries(request.headers));
  return accepted ? json(200, { received: true }) : fail(401, 'bad_signature');
}
