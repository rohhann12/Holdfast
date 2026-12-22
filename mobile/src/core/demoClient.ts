import { AC_MAX_SECONDS, BATTERY_MAX_SECONDS, MIN_SECONDS } from './limits';
import { RelayError, type MacStatus, type Power, type RelayClient } from './types';

export type DemoClientOptions = {
  now?: () => number;
  /**
   * Test state only. `stops`: a running session answers once, then the Mac goes quiet. The others
   * fail every call as a locked, revoked or offline Mac would.
   */
  testState?: 'remote_locked' | 'revoked' | 'offline' | 'stops';
};

/** `battery_no_estimate`: just unplugged, before macOS can say how long the charge will last. */
export type DemoPower = Power | 'battery_no_estimate';

export type DemoClient = RelayClient & {
  /** Plugs the simulated Mac in or out. */
  setPower(power: DemoPower): void;
};

const BATTERY_SECONDS = 3 * 3600 + 10 * 60;
const BATTERY_PERCENT = 46;

/** A simulated Mac: no pairing, no network. */
export function createDemoClient(options: DemoClientOptions = {}): DemoClient {
  const now = options.now ?? Date.now;
  let holdEndsAt = 0;
  let keepDisplay = false;
  let power: Power = 'ac';
  let batteryEndsAt: number | null = null;
  let cut = false;

  const maxSeconds = () => (power === 'ac' ? AC_MAX_SECONDS : BATTERY_MAX_SECONDS);
  const secondsLeft = () => Math.max(0, Math.ceil((holdEndsAt - now()) / 1000));

  const status = (): MacStatus => {
    const remainingSeconds = secondsLeft();
    const held = remainingSeconds > 0;
    return {
      held,
      remainingSeconds,
      keepDisplayOn: held && keepDisplay,
      available: true,
      power,
      maxSeconds: maxSeconds(),
      cutByBattery: held && cut,
      ...(power === 'battery' && { batteryPercent: BATTERY_PERCENT }),
      ...(batteryEndsAt !== null && {
        batterySeconds: Math.max(0, Math.round((batteryEndsAt - now()) / 1000)),
      }),
    };
  };

  const endAfter = (seconds: number) => {
    cut = false;
    holdEndsAt = now() + Math.min(seconds, maxSeconds()) * 1000;
    return status();
  };

  const checkRange = (value: number, max: number) => {
    if (!Number.isInteger(value) || value < 1 || value > max) {
      throw new RelayError('bad_request', 'That length is out of range.');
    }
  };
  const checkHeld = () => {
    if (!secondsLeft()) throw new RelayError('not_held', 'That session had already ended.');
  };

  const release = () => {
    holdEndsAt = 0;
    keepDisplay = false;
  };

  const setPower = (next: DemoPower) => {
    power = next === 'ac' ? 'ac' : 'battery';
    batteryEndsAt = next === 'battery' ? now() + BATTERY_SECONDS * 1000 : null;
    if (secondsLeft() > maxSeconds()) {
      endAfter(maxSeconds());
      cut = true;
    }
  };

  const simulated: RelayClient = {
    status: async () => status(),
    hold: async (minutes, keepDisplayOn) => {
      checkRange(minutes, AC_MAX_SECONDS / 60);
      keepDisplay = keepDisplayOn;
      return endAfter(minutes * 60);
    },
    extend: async (minutes) => {
      checkRange(minutes, AC_MAX_SECONDS / 60);
      checkHeld();
      return endAfter(secondsLeft() + minutes * 60);
    },
    setEnd: async (remainingSeconds) => {
      checkRange(remainingSeconds, AC_MAX_SECONDS);
      checkHeld();
      return endAfter(Math.max(MIN_SECONDS, remainingSeconds));
    },
    release: async () => {
      release();
      return status();
    },
    unpair: async () => release(),
  };

  const { testState } = options;
  if (!testState) return { ...simulated, setPower };

  if (testState === 'stops') {
    const startedAt = now();
    holdEndsAt = startedAt + 3600000;
    let answered = false;
    const quiet = async (): Promise<never> => {
      throw new RelayError('mac_offline', 'Demo test state: the Mac stopped answering.', {
        lastSeen: Math.floor(startedAt / 1000),
      });
    };
    const once = async () => {
      if (answered) return quiet();
      answered = true;
      return status();
    };
    return { status: once, hold: quiet, extend: quiet, setEnd: quiet, release: quiet, unpair: quiet, setPower };
  }

  const errors = {
    remote_locked: () => new RelayError('remote_locked', 'Demo test state: remote access is locked.'),
    revoked: () => new RelayError('unknown_device', 'Demo test state: this phone was revoked.'),
    offline: () => new RelayError('mac_offline', 'Demo test state: the Mac is offline.'),
  };
  const fail = async (): Promise<never> => {
    throw errors[testState]();
  };
  return { status: fail, hold: fail, extend: fail, setEnd: fail, release: fail, unpair: fail, setPower };
}
