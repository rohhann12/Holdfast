import { randomHex, requestSignature, responseSignature } from './crypto';
import {
  badResponse,
  exchange,
  HEX_32,
  HEX_64,
  relayError,
  relayOrigin,
  REMOTE_LOCKED,
  type RelayFetch,
  type Reply,
} from './transport';
import { RelayError, type Lid, type LidMode, type MacStatus, type Pairing, type RelayClient, type RelayErrorKind } from './types';

export type RelayClientOptions = { fetch?: RelayFetch; timeoutMs?: number; now?: () => number };

/** The Mac cannot sign these: it has not accepted the request's identity. */
const UNSIGNED_AUTH_ERRORS: Partial<Record<string, string>> = {
  unknown_device: 'This phone was removed from the Mac. Pair it again.',
  bad_signature: 'The Mac did not accept this phone’s key.',
  clock_skew: 'The phone and Mac clocks differ. Check the date and time on both.',
  replay: 'The Mac refused a repeated request. Try again.',
};

const SIGNED_ERRORS: Partial<Record<string, [number, string]>> = {
  bad_request: [400, 'The Mac rejected the request.'],
  remote_locked: [403, REMOTE_LOCKED],
  not_found: [404, 'The Mac does not support this request.'],
  not_held: [409, 'That session had already ended.'],
  no_lid: [409, 'This Mac has no lid.'],
  lid_setup_needed: [409, 'Turn on closed-lid mode in Holdfast on your Mac first.'],
  power_refused: [500, 'macOS refused to keep the Mac awake.'],
  storage_failed: [500, 'The Mac could not save the change.'],
};

const optionalInteger = (value: unknown, max: number) =>
  value === undefined || (Number.isSafeInteger(value) && (value as number) >= 0 && (value as number) <= max);

const LID_MODES: string[] = ['setup', 'off', 'ready', 'starting', 'active', 'stopped'] satisfies LidMode[];

/** A mode this version does not know is left out, so nothing is ever promised about it. */
function parseLid({ lidClosed, lidMode, lidStop }: Record<string, unknown>): { lid?: Lid } {
  if (lidClosed === undefined && lidMode === undefined) return {};
  if (
    typeof lidClosed !== 'boolean' ||
    typeof lidMode !== 'string' ||
    (lidStop !== undefined && typeof lidStop !== 'string')
  ) {
    throw badResponse();
  }
  if (!LID_MODES.includes(lidMode)) return {};
  return { lid: { closed: lidClosed, mode: lidMode as LidMode, ...(lidStop !== undefined && { stop: lidStop }) } };
}

function parseStatus(data: Record<string, unknown>): MacStatus {
  const { held, remainingSeconds, keepDisplayOn, available } = data;
  if (
    typeof held !== 'boolean' ||
    !Number.isSafeInteger(remainingSeconds) ||
    (remainingSeconds as number) < 0 ||
    typeof keepDisplayOn !== 'boolean' ||
    typeof available !== 'boolean'
  ) {
    throw badResponse();
  }
  const status = { held, remainingSeconds: remainingSeconds as number, keepDisplayOn, available, ...parseLid(data) };
  const { power, maxSeconds, cutByBattery, batteryPercent, batterySeconds } = data;
  if (maxSeconds === undefined) return status;
  if (
    (power !== 'ac' && power !== 'battery') ||
    !Number.isSafeInteger(maxSeconds) ||
    (maxSeconds as number) <= 0 ||
    typeof cutByBattery !== 'boolean' ||
    !optionalInteger(batteryPercent, 100) ||
    !optionalInteger(batterySeconds, Number.MAX_SAFE_INTEGER)
  ) {
    throw badResponse();
  }
  return {
    ...status,
    power,
    maxSeconds: maxSeconds as number,
    cutByBattery,
    ...(batteryPercent !== undefined && { batteryPercent: batteryPercent as number }),
    ...(batterySeconds !== undefined && { batterySeconds: batterySeconds as number }),
  };
}

function unsignedError(reply: Reply): RelayError {
  const fromRelay = relayError(reply);
  if (fromRelay) return fromRelay;
  const code = String(reply.data.error);
  const message = reply.status === 401 ? UNSIGNED_AUTH_ERRORS[code] : undefined;
  return message ? new RelayError(code as RelayErrorKind, message) : badResponse();
}

function signedError({ status, data }: Reply): RelayError {
  const code = String(data.error);
  const known = SIGNED_ERRORS[code];
  // `not_found` has no kind of its own.
  if (!known || known[0] !== status || code === 'not_found') return badResponse();
  return new RelayError(code as RelayErrorKind, known[1]);
}

export function createRelayClient(pairing: Pairing, options: RelayClientOptions = {}): RelayClient {
  const now = options.now ?? Date.now;

  async function request(method: 'GET' | 'POST', path: string, payload?: object) {
    const relay = relayOrigin(pairing.relay);
    const { macId, deviceId, deviceKey } = pairing;
    if (!relay || !HEX_32.test(macId) || !HEX_32.test(deviceId) || !HEX_64.test(deviceKey)) {
      throw new RelayError('unknown_device', 'This pairing is damaged. Pair the Mac again.');
    }
    const body = payload ? JSON.stringify(payload) : '';
    const time = Math.floor(now() / 1000);
    const nonce = randomHex();
    const headers: Record<string, string> = {
      'X-Holdfast-Device': deviceId,
      'X-Holdfast-Time': String(time),
      'X-Holdfast-Nonce': nonce,
      'X-Holdfast-Signature': requestSignature(deviceKey, method, path, time, nonce, body),
    };
    if (payload) headers['Content-Type'] = 'application/json';

    const reply = await exchange({
      url: `${relay}/v1/mac/${macId}${path}`,
      method,
      headers,
      body: payload ? body : undefined,
      fetch: options.fetch,
      timeoutMs: options.timeoutMs,
    });

    if (reply.signature !== responseSignature(deviceKey, nonce, reply.status, reply.text)) {
      // A success status without a valid signature is never a success.
      throw unsignedError(reply);
    }
    if (reply.status !== 200) throw signedError(reply);
    return reply.data;
  }

  return {
    status: async () => parseStatus(await request('GET', '/v1/status')),
    hold: async (minutes, keepDisplayOn) =>
      parseStatus(await request('POST', '/v1/hold', { minutes, keepDisplayOn })),
    extend: async (minutes) => parseStatus(await request('POST', '/v1/extend', { minutes })),
    setEnd: async (remainingSeconds) =>
      parseStatus(await request('POST', '/v1/set-end', { remainingSeconds })),
    setLid: async (on) => parseStatus(await request('POST', '/v1/lid', { on })),
    release: async () => parseStatus(await request('POST', '/v1/release', {})),
    unpair: async () => {
      await request('POST', '/v1/unpair', {});
    },
  };
}
