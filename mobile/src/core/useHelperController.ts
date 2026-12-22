import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import {
  RelayError,
  type ActionName,
  type Controller,
  type ControllerState,
  type LostSession,
  type MacStatus,
  type RelayClient,
  type RelayErrorKind,
} from './types';

type Snapshot = Omit<ControllerState, 'holdSecondsLeft' | 'stale'>;

/** Polls run every 10 seconds, so an answer older than this means at least one went missing. */
const STALE_MS = 25000;

/** Answers this close to the current end time are the same end, seen through rounding and delay. */
const SAME_END_MS = 2500;

/** An answer this much under the request was limited by the Mac, not by rounding or delay. */
const LIMITED_BY_SECONDS = 30;

/** Automatic status requests are never closer together than this. */
const MIN_POLL_MS = 5000;

type Session = {
  client: RelayClient;
  alive: boolean;
  busy: ActionName | null;
  /** Settles when the running action does. */
  idle: Promise<void>;
  /** Goes up with every action, so a poll can tell that its answer is out of date. */
  actions: number;
  polling: boolean;
  failedPolls: number;
  /** The latest state, for work that is already running. */
  latest: Snapshot;
  /** Epoch ms before which automatic refreshes are skipped. */
  quietUntil: number;
};

type Apply = (patch: Partial<Snapshot>) => void;

const EMPTY: Snapshot = {
  status: null,
  checkedAt: null,
  holdEndsAt: null,
  limited: false,
  lost: null,
  busy: null,
  error: null,
};

/** One of these can be a passing network problem. Anything else is a definite answer. */
const UNCERTAIN: RelayErrorKind[] = ['mac_timeout', 'timeout', 'network', 'bad_response'];

/** After these, the Mac may or may not have acted, so status is read again. */
const REREAD_AFTER: RelayErrorKind[] = [
  'mac_timeout',
  'timeout',
  'network',
  'bad_response',
  'not_held',
  'no_lid',
  'lid_setup_needed',
];

const toError = (error: unknown) =>
  error instanceof RelayError ? error : new RelayError('network', 'The request failed.');

function readStatus(session: Session) {
  session.quietUntil = Math.max(session.quietUntil, Date.now() + MIN_POLL_MS);
  return session.client.status();
}

const secondsUntil = (time: number | null) =>
  time === null ? 0 : Math.max(0, Math.ceil((time - Date.now()) / 1000));

const answered = (status: MacStatus): Partial<Snapshot> => {
  const checkedAt = Date.now();
  return {
    status,
    checkedAt,
    holdEndsAt: status.held ? checkedAt + status.remainingSeconds * 1000 : null,
    error: null,
  };
};

function lostSession(previous: Snapshot, next: Snapshot): LostSession | null {
  if (next.status) return null;
  if (next.error && next.error.kind !== 'mac_offline' && !UNCERTAIN.includes(next.error.kind)) return null;
  if (previous.status?.held && previous.holdEndsAt !== null && previous.checkedAt !== null) {
    return { endsAt: previous.holdEndsAt, answeredAt: previous.checkedAt, lid: previous.status.lid };
  }
  return previous.lost;
}

function merge(previous: Snapshot, patch: Partial<Snapshot>): Snapshot {
  const next = { ...previous, ...patch };
  const { holdEndsAt: end } = previous;
  if (end !== null && next.holdEndsAt !== null && next.checkedAt !== null) {
    const same = Math.abs(next.holdEndsAt - end) < SAME_END_MS;
    if (same && end > next.checkedAt) next.holdEndsAt = end;
  }
  if (!next.status?.held) next.limited = false;
  next.lost = lostSession(previous, next);
  return next;
}

/** `asked` is how many seconds the session should have left once this succeeds. */
async function command(
  session: Session,
  apply: Apply,
  send: () => Promise<MacStatus>,
  asked = 0,
) {
  try {
    const status = await send();
    apply({ ...answered(status), limited: status.remainingSeconds < asked - LIMITED_BY_SECONDS });
  } catch (caught) {
    const error = toError(caught);
    if (error.retryAfter) session.quietUntil = Date.now() + error.retryAfter * 1000;
    apply({ ...EMPTY, busy: session.busy, error });
    if (!session.alive || !REREAD_AFTER.includes(error.kind)) return;
    try {
      apply({ ...answered(await readStatus(session)), error });
    } catch {
      // The action's own error is the one worth showing.
    }
  }
}

async function load(session: Session, apply: Apply) {
  apply(answered(await readStatus(session)));
}

/** `client` must keep the same identity between renders (memoize it). */
export function useHelperController(client: RelayClient): Controller {
  const [state, setState] = useState<Snapshot & { client: RelayClient }>({ ...EMPTY, client });
  const [now, setNow] = useState(() => Date.now());
  const sessionRef = useRef<Session | null>(null);

  const applyTo = useCallback((session: Session, patch: Partial<Snapshot>) => {
    if (!session.alive) return;
    session.latest = merge(session.latest, patch);
    if (patch.checkedAt) setNow(patch.checkedAt);
    setState({ ...session.latest, client: session.client });
  }, []);

  const run = useCallback(
    async (name: ActionName, task: (session: Session, apply: Apply) => Promise<void>) => {
      const session = sessionRef.current;
      if (!session || session.client !== client || !session.alive || session.busy) return;
      const apply: Apply = (patch) => applyTo(session, patch);
      let settle!: () => void;
      session.idle = new Promise((resolve) => (settle = resolve));
      session.actions += 1;
      session.failedPolls = 0;
      session.busy = name;
      apply({ busy: name });
      try {
        await task(session, apply);
      } catch (caught) {
        const error = toError(caught);
        if (error.retryAfter) session.quietUntil = Date.now() + error.retryAfter * 1000;
        apply({ ...EMPTY, busy: name, error });
      } finally {
        session.busy = null;
        apply({ busy: null });
        settle();
      }
    },
    [client, applyTo],
  );

  const poll = useCallback(async () => {
    const session = sessionRef.current;
    if (!session || session.client !== client || !session.alive) return;
    if (session.busy || session.polling || Date.now() < session.quietUntil) return;
    const { actions } = session;
    session.polling = true;
    let patch: Partial<Snapshot> | null = null;
    try {
      const { error, ...answer } = answered(await readStatus(session));
      session.failedPolls = 0;
      patch = session.latest.status ? answer : { ...answer, error };
    } catch (caught) {
      const error = toError(caught);
      session.failedPolls += 1;
      if (error.kind === 'rate_limited') {
        session.quietUntil = Date.now() + (error.retryAfter ?? 60) * 1000;
      } else if (session.latest.status && (session.failedPolls > 1 || !UNCERTAIN.includes(error.kind))) {
        patch = { ...EMPTY, error };
      }
    } finally {
      session.polling = false;
    }
    if (patch && session.actions === actions) applyTo(session, patch);
  }, [client, applyTo]);

  const refresh = useCallback(() => run('refresh', load), [run]);
  const hold = useCallback(
    (minutes: number, keepDisplayOn: boolean) =>
      run('hold', (session, apply) =>
        command(session, apply, () => session.client.hold(minutes, keepDisplayOn), minutes * 60),
      ),
    [run],
  );
  const extend = useCallback(
    (minutes: number) =>
      run('extend', (session, apply) =>
        command(
          session,
          apply,
          () => session.client.extend(minutes),
          secondsUntil(session.latest.holdEndsAt) + minutes * 60,
        ),
      ),
    [run],
  );
  const setEnd = useCallback(
    async (remainingSeconds: number) => {
      while (sessionRef.current?.busy) await sessionRef.current.idle;
      await run('setEnd', (session, apply) =>
        command(session, apply, () => session.client.setEnd(remainingSeconds), remainingSeconds),
      );
    },
    [run],
  );
  const setLid = useCallback(
    (on: boolean) =>
      run('setLid', (session, apply) => command(session, apply, () => session.client.setLid(on))),
    [run],
  );
  const release = useCallback(
    () =>
      run('release', (session, apply) => command(session, apply, () => session.client.release())),
    [run],
  );

  useEffect(() => {
    const session: Session = {
      client,
      alive: true,
      busy: null,
      idle: Promise.resolve(),
      actions: 0,
      polling: false,
      failedPolls: 0,
      latest: EMPTY,
      quietUntil: 0,
    };
    sessionRef.current = session;
    void refresh();
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active' && Date.now() >= session.quietUntil) void refresh();
    });
    return () => {
      session.alive = false;
      subscription.remove();
    };
  }, [client, refresh]);

  const current = state.client === client ? state : EMPTY;
  const { status, checkedAt, holdEndsAt } = current;
  const holdSecondsLeft =
    holdEndsAt === null ? 0 : Math.max(0, Math.ceil((holdEndsAt - Math.max(now, checkedAt!)) / 1000));
  const counting = holdSecondsLeft > 0;

  useEffect(() => {
    if (!counting) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [counting]);

  return {
    status,
    checkedAt,
    holdSecondsLeft,
    holdEndsAt,
    stale: counting && now - checkedAt! > STALE_MS,
    limited: current.limited,
    lost: current.lost,
    busy: current.busy,
    error: current.error,
    refresh,
    poll,
    hold,
    extend,
    setEnd,
    setLid,
    release,
  };
}
