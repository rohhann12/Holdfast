import { BUILD, RELAY_RULE } from './build';
import { deriveDeviceKey, pairOkSignature, pairProof, randomHex } from './crypto';
import {
  aborted,
  badResponse,
  exchange,
  HEX_32,
  relayError,
  relayOrigin,
  type RelayFetch,
  type Reply,
} from './transport';
import { RelayError, type Pairing } from './types';

export type PairingQr = { relay: string; macId: string; name: string; secret: string };
export type PairingQrResult = { ok: true; qr: PairingQr } | { ok: false; reason: string };

export type PairDeviceInput = {
  qr: PairingQr;
  code: string;
  deviceName: string;
  signal?: AbortSignal;
  /** Called once, when the Mac starts asking its user to allow this phone. */
  onApprovalPending?: () => void;
  fetch?: RelayFetch;
  timeoutMs?: number;
};

const POLL_MS = 2000;
const WINDOW_MS = 120000;
const QR_KEYS = ['holdfast', 'id', 'name', 'relay', 'secret'];

const isName = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0 && value.length <= 100;

export function parsePairingQr(text: string): PairingQrResult {
  const fail = (reason = 'That is not a Holdfast pairing code.'): PairingQrResult => ({
    ok: false,
    reason,
  });
  if (text.length > 1024) return fail();
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return fail();
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return fail();
  const data = value as Record<string, unknown>;
  if ('holdfast' in data && data.holdfast !== 2) {
    return fail('This QR code is from a different Holdfast version. Update both apps.');
  }
  if (Object.keys(data).sort().join() !== QR_KEYS.join()) return fail();
  const { relay, id, name, secret } = data;
  if (typeof id !== 'string' || !HEX_32.test(id)) return fail();
  if (typeof secret !== 'string' || !HEX_32.test(secret)) return fail();
  if (!isName(name)) return fail();
  const origin = typeof relay === 'string' ? relayOrigin(relay) : null;
  if (!origin) {
    const shown = typeof relay === 'string' ? relay.replace(/[^\x21-\x7e]/g, '').slice(0, 60) : 'missing';
    return fail(`Build ${BUILD} can’t use this code’s relay (${shown}). It allows ${RELAY_RULE}.`);
  }
  return { ok: true, qr: { relay: origin, macId: id, name, secret } };
}

function pairingError(reply: Reply): RelayError {
  const { status, data } = reply;
  const is = (code: number, error: string) => status === code && data.error === error;
  if (is(403, 'denied')) return new RelayError('denied', 'The request was denied on the Mac.');
  if (is(403, 'wrong_code')) {
    const attemptsLeft = Number.isInteger(data.attemptsLeft) ? (data.attemptsLeft as number) : undefined;
    return new RelayError('wrong_code', 'That code is not right.', { attemptsLeft });
  }
  if (is(410, 'pairing_closed')) return closed();
  if (is(400, 'bad_request')) return new RelayError('bad_request', 'The Mac rejected the request.');
  if (is(409, 'too_many_devices')) {
    return new RelayError('too_many_devices', 'The Mac has too many paired devices. Remove one first.');
  }
  return relayError(reply) ?? badResponse();
}

const closed = () =>
  new RelayError('pairing_closed', 'Pairing closed. Show a new QR code on the Mac.');

const pause = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(aborted());
    const onAbort = () => {
      clearTimeout(timer);
      reject(aborted());
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort);
  });

/** Returns the verified pairing; the caller saves it with `pairingStore.save`. */
export async function pairDevice(input: PairDeviceInput): Promise<Pairing> {
  const { qr, signal } = input;
  const relay = relayOrigin(qr.relay);
  const code = input.code.trim();
  if (!relay || !HEX_32.test(qr.macId) || !HEX_32.test(qr.secret)) {
    throw new RelayError('bad_request', 'Scan the QR code again.');
  }
  if (!/^[0-9]{4}$/.test(code)) {
    throw new RelayError('bad_request', 'Enter the 4-digit code shown on the Mac.');
  }

  const deviceId = randomHex();
  const deviceKey = deriveDeviceKey(qr.secret, deviceId);
  const body = JSON.stringify({
    deviceId,
    deviceName: input.deviceName.trim().slice(0, 40) || 'Phone',
    proof: pairProof(qr.secret, code, deviceId),
  });
  const deadline = Date.now() + WINDOW_MS;
  let pending = false;

  while (Date.now() < deadline) {
    let wait = POLL_MS;
    try {
      const reply = await exchange({
        url: `${relay}/v1/mac/${qr.macId}/v1/pair`,
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
        fetch: input.fetch,
        timeoutMs: input.timeoutMs,
        signal,
      });
      if (reply.status === 200) {
        const { id, name } = reply.data;
        if (
          reply.signature !== pairOkSignature(deviceKey, deviceId, reply.text) ||
          id !== qr.macId ||
          !isName(name)
        ) {
          throw badResponse();
        }
        return { id: qr.macId, name, relay, macId: qr.macId, deviceId, deviceKey };
      }
      if (reply.status !== 202 || reply.data.error !== 'approval_pending') throw pairingError(reply);
      if (!pending) {
        pending = true;
        input.onApprovalPending?.();
      }
    } catch (error) {
      // Once the Mac is asking, the same request is safe to repeat after a blip.
      const transient =
        error instanceof RelayError &&
        ['network', 'timeout', 'mac_timeout', 'rate_limited'].includes(error.kind);
      if (!pending || !transient) throw error;
      wait = Math.max(POLL_MS, (error.retryAfter ?? 0) * 1000);
    }
    await pause(Math.min(wait, Math.max(0, deadline - Date.now())), signal);
  }
  throw closed();
}
