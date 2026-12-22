import { fetch as expoFetch } from 'expo/fetch';

import { createRelayClient } from '../relayClient';
import type { RelayFetch } from '../transport';
import { RelayError, type Pairing } from '../types';

jest.mock('expo/fetch', () => ({ fetch: jest.fn() }));
jest.mock('expo-crypto', () => ({
  getRandomBytes: (count: number) => new Uint8Array(jest.requireActual('crypto').randomBytes(count)),
}));

const { createHash, createHmac } = jest.requireActual('crypto');

type FetchArgs = Parameters<RelayFetch>;

const reply = (status: number, body: unknown, signature: string | null = null, retryAfter: string | null = null) => {
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  const headers: Record<string, string | null> = { 'X-Holdfast-Signature': signature, 'Retry-After': retryAfter };
  return { status, headers: { get: (name: string) => headers[name] ?? null }, text: async () => text };
};

const pairing: Pairing = {
  id: 'a'.repeat(32),
  name: 'Mac',
  relay: 'https://relay.example',
  macId: 'a'.repeat(32),
  deviceId: 'b'.repeat(32),
  deviceKey: 'c'.repeat(64),
};
const status = { held: true, remainingSeconds: 60, keepDisplayOn: false, available: true };

const sha = (text: string) => createHash('sha256').update(text).digest('hex');
const mac = (...parts: unknown[]) =>
  createHmac('sha256', pairing.deviceKey).update(parts.join('\n')).digest('hex');

/** Signs like the Mac does, over the nonce it received. */
function signed(code: number, body: unknown) {
  return jest.fn<ReturnType<RelayFetch>, FetchArgs>(async (_, init) => {
    const text = typeof body === 'string' ? body : JSON.stringify(body);
    return reply(code, text, mac('res', init.headers['X-Holdfast-Nonce'], code, sha(text)));
  });
}
const unsigned = (code: number, body: unknown, signature: string | null = null) =>
  jest.fn<ReturnType<RelayFetch>, FetchArgs>(async () => reply(code, body, signature));

const client = (fetch: RelayFetch) => createRelayClient(pairing, { fetch, now: () => 1800000000500 });

async function failure(promise: Promise<unknown>): Promise<RelayError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(RelayError);
    return error as RelayError;
  }
  throw new Error('expected a failure');
}

it.each([
  ['status', 'GET', '/v1/status', undefined],
  ['hold', 'POST', '/v1/hold', { minutes: 30, keepDisplayOn: true }],
  ['extend', 'POST', '/v1/extend', { minutes: 15 }],
  ['release', 'POST', '/v1/release', {}],
  ['unpair', 'POST', '/v1/unpair', {}],
] as const)('signs %s and accepts the signed reply', async (name, method, path, body) => {
  const fetch = signed(200, name === 'unpair' ? {} : status);
  const api = client(fetch);
  const result =
    name === 'hold' ? api.hold(30, true) : name === 'extend' ? api.extend(15) : api[name]();
  await expect(result).resolves.toEqual(name === 'unpair' ? undefined : status);

  const [url, init] = fetch.mock.calls[0];
  const raw = body ? JSON.stringify(body) : '';
  const nonce = init.headers['X-Holdfast-Nonce'];
  expect(url).toBe(`https://relay.example/v1/mac/${pairing.macId}${path}`);
  expect(init).toMatchObject({ method, redirect: 'error', credentials: 'omit' });
  expect(init.body).toBe(body ? raw : undefined);
  expect(nonce).toMatch(/^[0-9a-f]{32}$/);
  expect(init.headers['X-Holdfast-Device']).toBe(pairing.deviceId);
  expect(init.headers['X-Holdfast-Time']).toBe('1800000000');
  expect(init.headers['X-Holdfast-Signature']).toBe(
    mac('req', method, path, 1800000000, nonce, sha(raw)),
  );
  expect(JSON.stringify(init)).not.toContain(pairing.deviceKey);
});

it('uses expo/fetch by default', async () => {
  jest.mocked(expoFetch).mockImplementation(signed(200, status) as never);
  await expect(createRelayClient(pairing).status()).resolves.toEqual(status);
});

it.each([null, 'd'.repeat(64)])('never accepts a success signed %j', async (signature) => {
  for (const call of ['status', 'release', 'unpair'] as const) {
    const error = await failure(client(unsigned(200, status, signature))[call]());
    expect(error.kind).toBe('bad_response');
  }
});

it('rejects a reply signed for another request', async () => {
  const text = JSON.stringify(status);
  const stale = mac('res', 'e'.repeat(32), 200, sha(text));
  expect((await failure(client(unsigned(200, text, stale)).status())).kind).toBe('bad_response');
});

it.each([
  'no',
  [],
  {},
  { ...status, held: 'yes' },
  { ...status, remainingSeconds: -1 },
  { ...status, remainingSeconds: 1.5 },
  { ...status, keepDisplayOn: null },
  { ...status, available: undefined },
])('rejects malformed signed status %j', async (body) => {
  expect((await failure(client(signed(200, body)).status())).kind).toBe('bad_response');
});

it('reports when the Mac was last seen', async () => {
  const offline = unsigned(503, { error: 'mac_offline', lastSeen: 1799999000 });
  expect(await failure(client(offline).status())).toMatchObject({
    kind: 'mac_offline',
    lastSeen: 1799999000,
  });
  const never = unsigned(503, { error: 'mac_offline', lastSeen: null });
  expect((await failure(client(never).status())).lastSeen).toBeNull();
});

it.each([
  [504, 'mac_timeout'],
  [429, 'rate_limited'],
  [401, 'unknown_device'],
  [401, 'bad_signature'],
  [401, 'clock_skew'],
  [401, 'replay'],
] as const)('maps unsigned %i %s', async (code, kind) => {
  const fetch = unsigned(code, { error: kind, serverTime: 1 });
  expect((await failure(client(fetch).hold(5, false))).kind).toBe(kind);
});

it.each([
  [409, 'not_held'],
  [400, 'bad_request'],
  [500, 'power_refused'],
  [500, 'storage_failed'],
] as const)('maps signed %i %s, and distrusts it unsigned', async (code, kind) => {
  expect((await failure(client(signed(code, { error: kind })).extend(5))).kind).toBe(kind);
  expect((await failure(client(unsigned(code, { error: kind })).extend(5))).kind).toBe('bad_response');
});

it.each([
  [404, { error: 'not_found' }],
  [502, '<html>'],
  [200, { error: 'approval_pending' }],
  [403, { error: 'unknown_device' }],
])('treats unexpected %i %j as a bad response', async (code, body) => {
  expect((await failure(client(unsigned(code, body)).status())).kind).toBe('bad_response');
});

it('does not leak details from a thrown fetch', async () => {
  const fetch = jest.fn().mockRejectedValue(new Error(pairing.deviceKey));
  const error = await failure(client(fetch).status());
  expect(error.kind).toBe('network');
  expect(`${error.message} ${error.stack}`).not.toContain(pairing.deviceKey);
});

it('times out and aborts', async () => {
  let signal: AbortSignal | undefined;
  const fetch: RelayFetch = (_, init) => {
    signal = init.signal;
    return new Promise(() => {});
  };
  const error = await failure(createRelayClient(pairing, { fetch, timeoutMs: 10 }).status());
  expect(error.kind).toBe('timeout');
  expect(signal?.aborted).toBe(true);
});

it('sends nothing for a damaged pairing', async () => {
  const fetch = jest.fn();
  const bad = createRelayClient({ ...pairing, relay: 'http://evil.example' }, { fetch });
  expect((await failure(bad.status())).kind).toBe('unknown_device');
  expect(fetch).not.toHaveBeenCalled();
});

it('maps remote_locked whether or not it is signed', async () => {
  const body = { error: 'remote_locked' };
  for (const fetch of [signed(403, body), unsigned(403, body)]) {
    expect((await failure(client(fetch).status())).kind).toBe('remote_locked');
  }
});

it('reads Retry-After on a rate limit', async () => {
  const fetch = async () => reply(429, { error: 'rate_limited' }, null, '30');
  expect(await failure(client(fetch).status())).toMatchObject({ kind: 'rate_limited', retryAfter: 30 });
});

const powered = { ...status, power: 'ac', maxSeconds: 86400, cutByBattery: false };

it('sends a new end and returns what the Mac made of it', async () => {
  const fetch = signed(200, { ...powered, remainingSeconds: 28800, maxSeconds: 28800, power: 'battery' });
  await expect(client(fetch).setEnd(36000)).resolves.toMatchObject({ remainingSeconds: 28800, power: 'battery' });
  const [url, init] = fetch.mock.calls[0];
  expect(url).toBe(`https://relay.example/v1/mac/${pairing.macId}/v1/set-end`);
  expect(init).toMatchObject({ method: 'POST', body: '{"remainingSeconds":36000}' });
});

it('reads power and limits, and accepts an older Mac without them', async () => {
  await expect(client(signed(200, powered)).status()).resolves.toEqual(powered);
  expect(await client(signed(200, status)).status()).not.toHaveProperty('maxSeconds');
});

it.each([
  { ...powered, power: 'solar' },
  { ...powered, maxSeconds: 0 },
  { ...powered, maxSeconds: '86400' },
  { ...powered, cutByBattery: undefined },
])('rejects malformed limits %j', async (body) => {
  expect((await failure(client(signed(200, body)).status())).kind).toBe('bad_response');
});

it('reads the battery, and leaves out what the Mac did not send', async () => {
  const battery = { ...powered, power: 'battery', maxSeconds: 28800, batteryPercent: 16 };
  await expect(client(signed(200, { ...battery, batterySeconds: 2520 })).status()).resolves.toEqual({
    ...battery, batterySeconds: 2520,
  });
  expect(await client(signed(200, battery)).status()).not.toHaveProperty('batterySeconds');
  expect(await client(signed(200, powered)).status()).not.toHaveProperty('batteryPercent');
});

it.each([
  { ...powered, batteryPercent: 101 },
  { ...powered, batteryPercent: null },
  { ...powered, batterySeconds: -1 },
  { ...powered, batterySeconds: 90.5 },
])('rejects a malformed battery %j', async (body) => {
  expect((await failure(client(signed(200, body)).status())).kind).toBe('bad_response');
});

it('turns closed-lid mode on and reads the lid from the answer', async () => {
  const fetch = signed(200, { ...powered, lidClosed: false, lidMode: 'starting' });
  await expect(client(fetch).setLid(true)).resolves.toEqual({ ...powered, lid: { closed: false, mode: 'starting' } });
  const [url, init] = fetch.mock.calls[0];
  expect(url).toBe(`https://relay.example/v1/mac/${pairing.macId}/v1/lid`);
  expect(init).toMatchObject({ method: 'POST', body: '{"on":true}' });
  const stopped = signed(200, { ...powered, lidClosed: true, lidMode: 'stopped', lidStop: 'heat' });
  expect((await client(stopped).status()).lid).toEqual({ closed: true, mode: 'stopped', stop: 'heat' });
});

it('leaves out a lid that is missing or in a mode it does not know', async () => {
  expect(await client(signed(200, powered)).status()).not.toHaveProperty('lid');
  expect(await client(signed(200, { ...powered, lidClosed: true, lidMode: 'magic' })).status()).not.toHaveProperty('lid');
});

it.each([{ lidClosed: 'yes', lidMode: 'off' }, { lidClosed: true }, { lidMode: 'off' }, { lidClosed: true, lidMode: 'stopped', lidStop: 3 }])(
  'rejects a malformed lid %j',
  async (lid) => {
    expect((await failure(client(signed(200, { ...powered, ...lid })).status())).kind).toBe('bad_response');
  },
);

it.each(['no_lid', 'lid_setup_needed'])('reports %s from the Mac', async (error) => {
  expect((await failure(client(signed(409, { error })).setLid(true))).kind).toBe(error);
});
