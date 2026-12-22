
import { BUILD } from '../build';
import { pairDevice, parsePairingQr, type PairingQr } from '../pairing';
import type { RelayFetch } from '../transport';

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

const qr: PairingQr = {
  relay: 'https://relay.example',
  macId: 'a'.repeat(32),
  name: 'Desk Mac',
  secret: '0'.repeat(32),
};
const payload = { holdfast: 2, relay: qr.relay, id: qr.macId, name: qr.name, secret: qr.secret };
const hmac = (key: string, text: string) => createHmac('sha256', key).update(text).digest('hex');
const sha = (text: string) => createHash('sha256').update(text).digest('hex');

const pending = () => reply(202, { error: 'approval_pending' });
const approved = (body: unknown = { id: qr.macId, name: 'Desk Mac' }): RelayFetch => async (_, init) => {
  const { deviceId } = JSON.parse(init.body!);
  const key = hmac(qr.secret, `holdfast-device-v1\n${deviceId}`);
  const text = JSON.stringify(body);
  return reply(200, text, hmac(key, `pair-ok\n${deviceId}\n${sha(text)}`));
};

describe('parsePairingQr', () => {
  it('accepts the Mac’s payload and loopback http for development', () => {
    expect(parsePairingQr(JSON.stringify(payload))).toEqual({ ok: true, qr });
    const local = { ...payload, relay: 'http://127.0.0.1:8787/' };
    expect(parsePairingQr(JSON.stringify(local))).toMatchObject({
      ok: true,
      qr: { relay: 'http://127.0.0.1:8787' },
    });
  });

  describe('the Dock app’s test QR on a private network', () => {
    const flags = globalThis as unknown as { __DEV__: boolean };
    afterEach(() => {
      flags.__DEV__ = true;
    });
    // Byte for byte what Swift's JSONEncoder writes, escaped slashes included.
    const scanned = (relay: string) =>
      `{"secret":"${qr.secret}","id":"${qr.macId}","holdfast":2,"name":"Rohan’s MacBook Pro","relay":"${relay.replaceAll('/', '\\/')}"}`;

    it('is accepted by a development build', () => {
      expect(scanned('http://10.10.13.235:8790')).toContain('http:\\/\\/10.10.13.235:8790');
      expect(parsePairingQr(scanned('http://10.10.13.235:8790'))).toEqual({
        ok: true,
        qr: { ...qr, relay: 'http://10.10.13.235:8790', name: 'Rohan’s MacBook Pro' },
      });
    });

    it('is refused by a release build, which still takes https', () => {
      flags.__DEV__ = false;
      expect(parsePairingQr(scanned('http://10.10.13.235:8790')).ok).toBe(false);
      expect(parsePairingQr(scanned('https://relay.example')).ok).toBe(true);
    });

    it('names the build and the relay it refused, and never the secret', () => {
      const result = parsePairingQr(scanned('http://relay.example'));
      expect(result).toMatchObject({ ok: false, reason: expect.stringContaining(`Build ${BUILD}`) });
      expect(result).toMatchObject({ reason: expect.stringContaining('http://relay.example') });
      expect(JSON.stringify(result)).not.toContain(qr.secret);
    });
  });

  it.each([
    'hello',
    'null',
    '[]',
    'x'.repeat(2000),
    ...[
      { holdfast: 1 },
      { holdfast: '2' },
      { relay: 'http://relay.example' },
      { relay: 'relay.example' },
      { relay: 'https://user@relay.example' },
      { relay: 'https://relay.example/path' },
      { relay: 'https://relay.example?a=1' },
      { relay: 'https://relay.example#a' },
      { relay: 5 },
      { id: 'A'.repeat(32) },
      { id: 'a'.repeat(31) },
      { secret: 'zz' },
      { secret: undefined },
      { name: '' },
      { extra: true },
    ].map((change) => JSON.stringify({ ...payload, ...change })),
  ])('rejects %s', (text) => {
    expect(parsePairingQr(text)).toEqual({ ok: false, reason: expect.any(String) });
  });
});

describe('pairDevice', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  const start = (fetch: RelayFetch, extra: Partial<Parameters<typeof pairDevice>[0]> = {}) => {
    const done = pairDevice({ qr, code: '4821', deviceName: ' iPhone ', fetch, ...extra });
    const outcome = done.then(
      (value) => ({ value, error: undefined }),
      (error) => ({ value: undefined, error }),
    );
    return outcome;
  };
  const scripted = (...steps: RelayFetch[]) =>
    jest.fn<ReturnType<RelayFetch>, FetchArgs>((...args) =>
      (steps.length > 1 ? steps.shift()! : steps[0])(...args),
    );

  it('polls while the Mac asks, then returns the verified pairing', async () => {
    const onApprovalPending = jest.fn();
    const fetch = scripted(async () => pending(), async () => pending(), approved());
    const outcome = start(fetch, { onApprovalPending });
    await jest.advanceTimersByTimeAsync(1999);
    expect(fetch).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(2001);
    const { value } = await outcome;

    const [url, init] = fetch.mock.calls[0];
    const sent = JSON.parse(init.body!);
    expect(url).toBe(`https://relay.example/v1/mac/${qr.macId}/v1/pair`);
    expect(sent).toEqual({
      deviceId: expect.stringMatching(/^[0-9a-f]{32}$/),
      deviceName: 'iPhone',
      proof: hmac(qr.secret, `pair\n4821\n${sent.deviceId}`),
    });
    expect(init.body).not.toContain(qr.secret);
    expect(fetch.mock.calls[2][1].body).toBe(init.body);
    expect(onApprovalPending).toHaveBeenCalledTimes(1);
    expect(value).toEqual({
      id: qr.macId,
      macId: qr.macId,
      name: 'Desk Mac',
      relay: qr.relay,
      deviceId: sent.deviceId,
      deviceKey: hmac(qr.secret, `holdfast-device-v1\n${sent.deviceId}`),
    });
  });

  it.each([
    ['an unsigned 200', async () => reply(200, { id: qr.macId, name: 'x' })],
    ['a wrongly signed 200', async () => reply(200, { id: qr.macId, name: 'x' }, 'f'.repeat(64))],
    ['another Mac id', approved({ id: 'b'.repeat(32), name: 'x' })],
    ['a missing name', approved({ id: qr.macId })],
  ] as [string, RelayFetch][])('rejects %s', async (_, step) => {
    const { error } = await start(scripted(step));
    expect(error).toMatchObject({ kind: 'bad_response' });
  });

  it.each([
    [403, { error: 'denied' }, 'denied'],
    [403, { error: 'remote_locked' }, 'remote_locked'],
    [410, { error: 'pairing_closed' }, 'pairing_closed'],
    [400, { error: 'bad_request' }, 'bad_request'],
    [409, { error: 'too_many_devices' }, 'too_many_devices'],
    [503, { error: 'mac_offline', lastSeen: null }, 'mac_offline'],
    [504, { error: 'mac_timeout' }, 'mac_timeout'],
    [429, { error: 'rate_limited' }, 'rate_limited'],
  ])('fails on %i %j', async (code, body, kind) => {
    const { error } = await start(scripted(async () => reply(code, body)));
    expect(error).toMatchObject({ kind });
  });

  it('passes on the attempts left after a wrong code', async () => {
    const step = async () => reply(403, { error: 'wrong_code', attemptsLeft: 3 });
    const { error } = await start(scripted(step));
    expect(error).toMatchObject({ kind: 'wrong_code', attemptsLeft: 3 });
  });

  it('keeps polling through a blip once approval is pending', async () => {
    const fetch = scripted(
      async () => pending(),
      async () => {
        throw new Error('offline');
      },
      approved(),
    );
    const outcome = start(fetch);
    await jest.advanceTimersByTimeAsync(4000);
    expect((await outcome).value?.macId).toBe(qr.macId);
  });

  it('waits as long as Retry-After asks while approval is pending', async () => {
    const fetch = scripted(
      async () => pending(),
      async () => reply(429, { error: 'rate_limited' }, null, '10'),
      approved(),
    );
    const outcome = start(fetch);
    await jest.advanceTimersByTimeAsync(11999);
    expect(fetch).toHaveBeenCalledTimes(2);
    await jest.advanceTimersByTimeAsync(1);
    expect((await outcome).value?.macId).toBe(qr.macId);
  });

  it('gives up after 120 seconds', async () => {
    const fetch = scripted(async () => pending());
    const outcome = start(fetch);
    await jest.advanceTimersByTimeAsync(121000);
    expect((await outcome).error).toMatchObject({ kind: 'pairing_closed' });
    expect(fetch).toHaveBeenCalledTimes(60);
  });

  it.each(['waiting', 'requesting'])('stops when aborted while %s', async (stage) => {
    const controller = new AbortController();
    const fetch = scripted(
      stage === 'waiting' ? async () => pending() : () => new Promise(() => {}),
    );
    const outcome = start(fetch, { signal: controller.signal });
    await jest.advanceTimersByTimeAsync(100);
    controller.abort();
    expect((await outcome).error).toMatchObject({ kind: 'aborted' });
    await jest.advanceTimersByTimeAsync(10000);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it.each(['12', '12345', 'abcd'])('does not send the code %s', async (code) => {
    const fetch = scripted(async () => pending());
    const { error } = await start(fetch, { code });
    expect(error).toMatchObject({ kind: 'bad_request' });
    expect(fetch).not.toHaveBeenCalled();
  });
});
