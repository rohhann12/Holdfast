import { act, renderHook } from '@testing-library/react-native';
import { AppState, type AppStateStatus } from 'react-native';

import { createDemoClient } from '../demoClient';
import { RelayError, type MacStatus, type RelayClient } from '../types';
import { useHelperController } from '../useHelperController';

const idle: MacStatus = { held: false, remainingSeconds: 0, keepDisplayOn: false, available: true };
const held: MacStatus = { held: true, remainingSeconds: 90, keepDisplayOn: true, available: true };

function fake(overrides: Partial<RelayClient> = {}) {
  const mocks = {
    status: jest.fn(async () => idle),
    hold: jest.fn(async () => held),
    extend: jest.fn(async () => ({ ...held, remainingSeconds: 990 })),
    setEnd: jest.fn(async (remainingSeconds: number) => ({ ...held, remainingSeconds })),
    setLid: jest.fn(async (on: boolean) => ({ ...held, lid: { closed: false, mode: on ? 'starting' : 'off' } as const })),
    release: jest.fn(async () => idle),
    unpair: jest.fn(async () => {}),
  } satisfies RelayClient;
  return Object.assign(mocks, overrides);
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => (resolve = done));
  return { promise, resolve };
}

const advance = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
const mount = (client: RelayClient) =>
  renderHook((current: RelayClient) => useHelperController(current), { initialProps: client });

let onAppState: (state: AppStateStatus) => void;
const remove = jest.fn();

beforeEach(() => {
  jest.useFakeTimers();
  remove.mockClear();
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_, listener) => {
    onAppState = listener;
    return { remove };
  });
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

it('refreshes on mount', async () => {
  const { result } = await mount(fake());
  expect(result.current).toMatchObject({ status: idle, busy: null, error: null, holdSecondsLeft: 0 });
  expect(result.current.checkedAt).toEqual(expect.any(Number));
});

it('refreshes on foreground only', async () => {
  const client = fake();
  await mount(client);
  await act(async () => onAppState('background'));
  expect(client.status).toHaveBeenCalledTimes(1);
  await act(async () => onAppState('active'));
  expect(client.status).toHaveBeenCalledTimes(1);
  await advance(5000);
  await act(async () => onAppState('active'));
  expect(client.status).toHaveBeenCalledTimes(2);
});

it('stays quiet on foreground for as long as Retry-After asks', async () => {
  const client = fake();
  client.status.mockRejectedValueOnce(new RelayError('rate_limited', 'wait', { retryAfter: 30 }));
  await mount(client);
  await advance(29000);
  await act(async () => onAppState('active'));
  expect(client.status).toHaveBeenCalledTimes(1);
  await advance(1000);
  await act(async () => onAppState('active'));
  expect(client.status).toHaveBeenCalledTimes(2);
});

it('counts the hold down locally', async () => {
  const { result } = await mount(fake({ status: jest.fn(async () => held) }));
  expect(result.current.holdSecondsLeft).toBe(90);
  await advance(5000);
  expect(result.current.holdSecondsLeft).toBe(85);
  await advance(100000);
  expect(result.current.holdSecondsLeft).toBe(0);
});

it('holds, extends and releases', async () => {
  const client = fake();
  const { result } = await mount(client);
  await act(async () => result.current.hold(30, true));
  expect(client.hold).toHaveBeenCalledWith(30, true);
  expect(result.current).toMatchObject({ status: held, holdSecondsLeft: 90 });
  await act(async () => result.current.extend(15));
  expect(client.extend).toHaveBeenCalledWith(15);
  expect(result.current.holdSecondsLeft).toBe(990);
  await act(async () => result.current.release());
  expect(result.current).toMatchObject({ status: idle, holdSecondsLeft: 0 });
});

it('clears stale status when a refresh fails', async () => {
  const client = fake({ status: jest.fn(async () => held) });
  const { result } = await mount(client);
  const error = new RelayError('mac_offline', 'off', { lastSeen: 5 });
  client.status.mockRejectedValue(error);
  await act(async () => result.current.refresh());
  expect(result.current).toMatchObject({
    status: null, checkedAt: null, holdSecondsLeft: 0, error, busy: null,
  });
});

it.each(['mac_timeout', 'timeout', 'network', 'bad_response', 'not_held'] as const)(
  're-reads status after %s without claiming success',
  async (kind) => {
    const client = fake();
    const { result } = await mount(client);
    client.extend.mockRejectedValueOnce(new RelayError(kind, 'no'));
    await act(async () => result.current.extend(15));
    expect(client.status).toHaveBeenCalledTimes(2);
    expect(client.extend).toHaveBeenCalledTimes(1);
    expect(result.current).toMatchObject({ status: idle, error: { kind }, busy: null });
  },
);

it('leaves status empty when the re-read fails too', async () => {
  const client = fake();
  const { result } = await mount(client);
  client.hold.mockRejectedValueOnce(new RelayError('mac_timeout', 'slow'));
  client.status.mockRejectedValueOnce(new RelayError('mac_offline', 'off'));
  await act(async () => result.current.hold(5, false));
  expect(result.current).toMatchObject({ status: null, error: { kind: 'mac_timeout' } });
});

it.each(['mac_offline', 'rate_limited', 'clock_skew', 'unknown_device', 'remote_locked'] as const)(
  'clears status and does not re-read after %s',
  async (kind) => {
    const client = fake();
    const { result } = await mount(client);
    client.release.mockRejectedValueOnce(new RelayError(kind, 'no'));
    await act(async () => result.current.release());
    expect(client.status).toHaveBeenCalledTimes(1);
    expect(result.current).toMatchObject({ status: null, error: { kind }, busy: null });
  },
);

it('does not overlap actions', async () => {
  const pending = deferred<MacStatus>();
  const client = fake({ hold: jest.fn(() => pending.promise) });
  const { result } = await mount(client);
  await act(async () => {
    void result.current.hold(5, false);
    void result.current.hold(5, false);
    void result.current.release();
    onAppState('active');
  });
  expect(result.current.busy).toBe('hold');
  expect(client.hold).toHaveBeenCalledTimes(1);
  expect(client.release).not.toHaveBeenCalled();
  expect(client.status).toHaveBeenCalledTimes(1);
  await act(async () => pending.resolve(held));
  expect(result.current).toMatchObject({ busy: null, status: held });
});

it('ignores results from a previous client', async () => {
  const slow = deferred<MacStatus>();
  const first = fake({ status: jest.fn(() => slow.promise) });
  const next = deferred<MacStatus>();
  const second = fake({ status: jest.fn(() => next.promise) });
  const { result, rerender } = await mount(first);
  await rerender(second);
  expect(result.current).toMatchObject({ status: null, busy: 'refresh' });
  await act(async () => slow.resolve(held));
  expect(result.current).toMatchObject({ status: null, busy: 'refresh' });
  await act(async () => next.resolve(idle));
  expect(result.current).toMatchObject({ status: idle, busy: null });
});

it('does not carry status over to a new client', async () => {
  const { result, rerender } = await mount(fake({ status: jest.fn(async () => held) }));
  await rerender(fake({ status: jest.fn(() => new Promise<never>(() => {})) }));
  expect(result.current).toMatchObject({ status: null, error: null, holdSecondsLeft: 0 });
});

it('stops listening when unmounted', async () => {
  const { unmount } = await mount(fake());
  await unmount();
  expect(remove).toHaveBeenCalled();
});

it('works end to end with the demo client', async () => {
  const { result } = await mount(createDemoClient());
  await act(async () => result.current.hold(10, false));
  await act(async () => result.current.extend(5));
  expect(result.current.holdSecondsLeft).toBe(900);
});

it('sets a new end and reports when the Mac allowed less', async () => {
  const client = fake();
  const { result } = await mount(client);
  await act(async () => result.current.setEnd(1200));
  expect(result.current).toMatchObject({ holdSecondsLeft: 1200, limited: false, busy: null });
  client.setEnd.mockResolvedValueOnce({ ...held, remainingSeconds: 28800 });
  await act(async () => result.current.setEnd(36000));
  expect(result.current).toMatchObject({ holdSecondsLeft: 28800, limited: true });
  await act(async () => result.current.release());
  expect(result.current.limited).toBe(false);
});

it('knows an extension was limited from the time that was left', async () => {
  const client = fake({ status: jest.fn(async () => ({ ...held, remainingSeconds: 27900 })) });
  const { result } = await mount(client);
  client.extend.mockResolvedValueOnce({ ...held, remainingSeconds: 28800 });
  await act(async () => result.current.extend(15));
  expect(result.current.limited).toBe(false);
  client.extend.mockResolvedValueOnce({ ...held, remainingSeconds: 28800 });
  await act(async () => result.current.extend(15));
  expect(result.current.limited).toBe(true);
});

it('sends a new end after the request that is already running', async () => {
  const slow = deferred<MacStatus>();
  const client = fake({ status: jest.fn(() => slow.promise) });
  const { result } = await mount(client);
  let sent!: Promise<void>;
  await act(async () => { sent = result.current.setEnd(1200); });
  expect(client.setEnd).not.toHaveBeenCalled();
  await act(async () => { slow.resolve(held); await sent; });
  expect(client.setEnd).toHaveBeenCalledWith(1200);
  expect(result.current.holdSecondsLeft).toBe(1200);
});

it('polls without showing as busy, and picks up a change made on the Mac', async () => {
  const client = fake({ status: jest.fn(async () => held) });
  const { result } = await mount(client);
  await act(async () => result.current.poll());
  expect(client.status).toHaveBeenCalledTimes(1);
  await advance(10000);
  const slow = deferred<MacStatus>();
  client.status.mockReturnValueOnce(slow.promise);
  await act(async () => { void result.current.poll(); });
  expect(result.current.busy).toBeNull();
  await act(async () => slow.resolve({ ...held, remainingSeconds: 900 }));
  expect(result.current.holdSecondsLeft).toBe(900);
});

it('keeps the end time still when a poll only differs by rounding', async () => {
  const client = fake({ status: jest.fn(async () => held) });
  const { result } = await mount(client);
  const end = result.current.holdEndsAt;
  await advance(10000);
  client.status.mockResolvedValueOnce({ ...held, remainingSeconds: 79 });
  await act(async () => result.current.poll());
  expect(result.current.holdEndsAt).toBe(end);
});

it('drops a poll that an action overtook', async () => {
  const client = fake({ status: jest.fn(async () => held) });
  const { result } = await mount(client);
  await advance(10000);
  const slow = deferred<MacStatus>();
  client.status.mockReturnValueOnce(slow.promise);
  await act(async () => { void result.current.poll(); });
  await act(async () => result.current.setEnd(1200));
  await act(async () => slow.resolve(held));
  expect(result.current.holdSecondsLeft).toBe(1200);
});

it('allows one failed poll, then says the Mac cannot be reached, then recovers', async () => {
  const client = fake({ status: jest.fn(async () => held) });
  const { result } = await mount(client);
  const poll = async () => { await advance(10000); await act(async () => result.current.poll()); };
  client.status.mockRejectedValueOnce(new RelayError('network', 'x'));
  await poll();
  expect(result.current).toMatchObject({ status: held, error: null });
  client.status.mockRejectedValueOnce(new RelayError('network', 'x')).mockRejectedValueOnce(new RelayError('network', 'x'));
  await poll();
  expect(result.current).toMatchObject({ status: null, error: { kind: 'network' } });
  const { error } = result.current;
  await poll();
  expect(result.current.error).toBe(error);
  await poll();
  expect(result.current).toMatchObject({ status: held, error: null });
});

it('believes a definite answer to a poll at once', async () => {
  const client = fake({ status: jest.fn(async () => held) });
  const { result } = await mount(client);
  await advance(10000);
  client.status.mockRejectedValueOnce(new RelayError('mac_offline', 'x'));
  await act(async () => result.current.poll());
  expect(result.current).toMatchObject({ status: null, error: { kind: 'mac_offline' } });
});

it('calls a session stale once answers stop, and healthy again when one comes', async () => {
  const long = { ...held, remainingSeconds: 3600 };
  const client = fake({ status: jest.fn(async () => long) });
  const { result } = await mount(client);
  await advance(25000);
  expect(result.current.stale).toBe(false);
  await advance(1000);
  expect(result.current).toMatchObject({ stale: true, status: long });
  await act(async () => result.current.poll());
  expect(result.current.stale).toBe(false);
});

it('never calls an idle Mac stale', async () => {
  const { result } = await mount(fake());
  await advance(120000);
  expect(result.current.stale).toBe(false);
});

it.each(['mac_offline', 'mac_timeout', 'network'] as const)(
  'remembers the session a Mac had when it went quiet with %s, until it answers',
  async (kind) => {
    const client = fake({ status: jest.fn(async () => held) });
    const { result } = await mount(client);
    const lost = { endsAt: result.current.holdEndsAt, answeredAt: result.current.checkedAt };
    client.status.mockRejectedValue(new RelayError(kind, 'x'));
    await act(async () => result.current.refresh());
    expect(result.current).toMatchObject({ status: null, holdSecondsLeft: 0, lost });
    await act(async () => result.current.refresh());
    expect(result.current.lost).toEqual(lost);
    client.status.mockResolvedValue(idle);
    await act(async () => result.current.refresh());
    expect(result.current).toMatchObject({ status: idle, lost: null });
  },
);

it('has no lost session without one running, or after a definite refusal', async () => {
  const client = fake();
  const { result } = await mount(client);
  client.status.mockRejectedValueOnce(new RelayError('mac_offline', 'x'));
  await act(async () => result.current.refresh());
  expect(result.current.lost).toBeNull();
  await act(async () => result.current.hold(5, false));
  client.status.mockRejectedValueOnce(new RelayError('unknown_device', 'x'));
  await act(async () => result.current.refresh());
  expect(result.current).toMatchObject({ lost: null, error: { kind: 'unknown_device' } });
});

it('takes the lid from the Mac’s answer, and keeps it when the Mac goes quiet', async () => {
  const client = fake({ status: jest.fn(async () => held) });
  const { result } = await mount(client);
  await act(() => result.current.setLid(true));
  expect(client.setLid).toHaveBeenCalledWith(true);
  expect(result.current.status?.lid).toEqual({ closed: false, mode: 'starting' });
  client.status = jest.fn(async () => { throw new RelayError('mac_offline', 'x'); });
  await advance(5000);
  await act(() => result.current.poll());
  expect(result.current.lost?.lid).toEqual({ closed: false, mode: 'starting' });
});

it('reads the status again when the Mac has to be set up first', async () => {
  const client = fake({ setLid: jest.fn(async () => { throw new RelayError('lid_setup_needed', 'x'); }) });
  const { result } = await mount(client);
  await act(() => result.current.setLid(true));
  expect(result.current).toMatchObject({ status: idle, error: { kind: 'lid_setup_needed' } });
});
