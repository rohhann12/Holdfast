import { fetch as expoFetch } from 'expo/fetch';

import { RelayError } from './types';

export type RelayFetch = (
  url: string,
  init: {
    method: 'GET' | 'POST';
    headers: Record<string, string>;
    body?: string;
    signal: AbortSignal;
    redirect: 'error';
    credentials: 'omit';
  },
) => Promise<{
  status: number;
  headers: { get(name: string): string | null };
  text(): Promise<string>;
}>;

export type Reply = {
  status: number;
  text: string;
  data: Record<string, unknown>;
  signature: string | null;
  retryAfter: string | null;
};

export const DEFAULT_TIMEOUT_MS = 15000;

export const HEX_32 = /^[0-9a-f]{32}$/;
export const HEX_64 = /^[0-9a-f]{64}$/;

function isPrivateIPv4(host: string): boolean {
  const parts = host.split('.');
  if (parts.length !== 4 || !parts.every((part) => /^(0|[1-9][0-9]{0,2})$/.test(part) && Number(part) < 256)) {
    return false;
  }
  const [a, b] = parts.map(Number);
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

/**
 * https anywhere, plain http only to this device. Development builds also allow http to a private
 * IPv4 address, so a phone can reach a test relay on the same network. Origin only.
 */
export function relayOrigin(input: string): string | null {
  const match = /^(https?):\/\/(\[::1\]|[a-z0-9_-]+(?:\.[a-z0-9_-]+)*)(?::([0-9]{1,5}))?\/?$/i.exec(input);
  if (!match) return null;
  const scheme = match[1].toLowerCase();
  const host = match[2].toLowerCase();
  const port = match[3] === undefined ? null : Number(match[3]);
  if (port !== null && (port < 1 || port > 65535)) return null;
  const local = ['127.0.0.1', 'localhost', '[::1]'].includes(host) || (__DEV__ && isPrivateIPv4(host));
  if (scheme === 'http' && !local) return null;
  return `${scheme}://${host}${port === null ? '' : `:${port}`}`;
}

export const badResponse = () => new RelayError('bad_response', 'The reply could not be verified.');

function parseObject(text: string): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(text);
    if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
      return value as Record<string, unknown>;
    }
  } catch {}
  return {};
}

type Call = {
  url: string;
  method: 'GET' | 'POST';
  headers?: Record<string, string>;
  body?: string;
  fetch?: RelayFetch;
  timeoutMs?: number;
  signal?: AbortSignal;
};

export const aborted = () => new RelayError('aborted', 'Cancelled.');

export async function exchange(call: Call): Promise<Reply> {
  if (call.signal?.aborted) throw aborted();
  const send = call.fetch ?? (expoFetch as unknown as RelayFetch);
  const controller = new AbortController();
  let fail!: (error: RelayError) => void;
  const interrupted = new Promise<never>((_, reject) => {
    fail = (error) => {
      reject(error);
      controller.abort();
    };
  });
  const timer = setTimeout(
    () => fail(new RelayError('timeout', 'No answer in time.')),
    call.timeoutMs ?? DEFAULT_TIMEOUT_MS,
  );
  const onAbort = () => fail(aborted());
  call.signal?.addEventListener('abort', onAbort);

  const attempt = async (): Promise<Reply> => {
    const response = await send(call.url, {
      method: call.method,
      headers: call.headers ?? {},
      body: call.body,
      signal: controller.signal,
      redirect: 'error',
      credentials: 'omit',
    });
    const text = await response.text();
    return {
      status: response.status,
      text,
      data: parseObject(text),
      signature: response.headers.get('X-Holdfast-Signature'),
      retryAfter: response.headers.get('Retry-After'),
    };
  };

  try {
    return await Promise.race([interrupted, attempt()]);
  } catch (error) {
    // Other errors are replaced on purpose: they may echo request details.
    throw error instanceof RelayError
      ? error
      : new RelayError('network', 'The relay could not be reached.');
  } finally {
    clearTimeout(timer);
    call.signal?.removeEventListener('abort', onAbort);
  }
}

export const REMOTE_LOCKED = 'Remote access is not enabled for this Mac.';

/** Errors the relay itself sends. They are unsigned and can only ever mean failure. */
export function relayError({ status, data, retryAfter }: Reply): RelayError | null {
  if (status === 403 && data.error === 'remote_locked') {
    return new RelayError('remote_locked', REMOTE_LOCKED);
  }
  if (status === 503 && data.error === 'mac_offline') {
    const lastSeen = typeof data.lastSeen === 'number' ? data.lastSeen : null;
    return new RelayError('mac_offline', 'Your Mac is offline or asleep.', { lastSeen });
  }
  if (status === 504 && data.error === 'mac_timeout') {
    return new RelayError('mac_timeout', 'Your Mac is offline or asleep.');
  }
  if (status === 429 && data.error === 'rate_limited') {
    const seconds = /^[0-9]{1,5}$/.test(retryAfter ?? '') ? Number(retryAfter) : undefined;
    return new RelayError('rate_limited', 'Too many requests. Wait a moment.', { retryAfter: seconds });
  }
  return null;
}
