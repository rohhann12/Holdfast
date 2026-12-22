export type MacStatus = {
  held: boolean;
  remainingSeconds: number;
  keepDisplayOn: boolean;
  /** The Mac's opt-in "Available" mode. */
  available: boolean;
  power?: Power;
  /** The longest a session may have left right now. Missing on older Macs, which cannot shorten a session. */
  maxSeconds?: number;
  /** This session was cut because the Mac was unplugged. */
  cutByBattery?: boolean;
  /** 0 to 100. Missing without a battery, and on older Macs. */
  batteryPercent?: number;
  /** About how long the charge should last. Missing on mains power and while macOS has no estimate. */
  batterySeconds?: number;
  /** Missing on a Mac without a lid, and on Macs that do not report one. */
  lid?: Lid;
};

export type Power = 'ac' | 'battery';

/**
 * Closed-lid mode, which keeps a session going with the lid closed. `setup`: never turned on at the Mac, which has to
 * come first. `ready`: on, waiting for a session. `starting`: asked, not accepted by macOS yet. Only `active` means
 * macOS has accepted it. `stopped`: it ended early.
 */
export type LidMode = 'setup' | 'off' | 'ready' | 'starting' | 'active' | 'stopped';

export type Lid = {
  closed: boolean;
  mode: LidMode;
  /** Why it stopped: `battery`, `heat`, `slept`, `refused`, or a reason this version does not know. */
  stop?: string;
};

export type RelayErrorKind =
  | 'mac_offline'
  | 'mac_timeout'
  | 'rate_limited'
  | 'clock_skew'
  /** The Mac no longer knows this phone: it was revoked or removed. */
  | 'unknown_device'
  /** The Mac's owner is not entitled to remote access (provisional relay code). */
  | 'remote_locked'
  | 'bad_signature'
  | 'replay'
  | 'not_held'
  | 'no_lid'
  /** Closed-lid mode has to be turned on at the Mac the first time. */
  | 'lid_setup_needed'
  | 'wrong_code'
  | 'denied'
  | 'pairing_closed'
  | 'too_many_devices'
  | 'bad_request'
  | 'power_refused'
  | 'storage_failed'
  | 'network'
  | 'timeout'
  | 'aborted'
  | 'bad_response';

export type RelayErrorDetails = {
  /** mac_offline: unix seconds, null if the relay never saw the Mac. */
  lastSeen?: number | null;
  /** wrong_code */
  attemptsLeft?: number;
  /** rate_limited: seconds from Retry-After. */
  retryAfter?: number;
};

export class RelayError extends Error {
  readonly lastSeen?: number | null;
  readonly attemptsLeft?: number;
  readonly retryAfter?: number;

  constructor(
    readonly kind: RelayErrorKind,
    message: string,
    details: RelayErrorDetails = {},
  ) {
    super(message);
    this.name = 'RelayError';
    this.lastSeen = details.lastSeen;
    this.attemptsLeft = details.attemptsLeft;
    this.retryAfter = details.retryAfter;
  }
}

export interface RelayClient {
  status(): Promise<MacStatus>;
  hold(minutes: number, keepDisplayOn: boolean): Promise<MacStatus>;
  extend(minutes: number): Promise<MacStatus>;
  /** Makes the running session end this long after the Mac gets the request. */
  setEnd(remainingSeconds: number): Promise<MacStatus>;
  /** Turns closed-lid mode on or off. It is a setting on the Mac, not part of one session. */
  setLid(on: boolean): Promise<MacStatus>;
  release(): Promise<MacStatus>;
  unpair(): Promise<void>;
}

export type Pairing = {
  /** Same as `macId`, so pairing a Mac again replaces its record. */
  id: string;
  name: string;
  relay: string;
  macId: string;
  deviceId: string;
  deviceKey: string;
};

export interface PairingStore {
  /** False where no secure storage exists (web); real pairing is then disabled. */
  readonly available: boolean;
  list(): Promise<Pairing[]>;
  save(pairing: Pairing): Promise<void>;
  remove(id: string): Promise<void>;
}

export type Connection =
  | { kind: 'demo' }
  | { kind: 'paired'; pairing: Pairing };

export type ActionName = 'refresh' | 'hold' | 'extend' | 'setEnd' | 'setLid' | 'release';

export type LostSession = {
  /** Local epoch ms when it was due to end. */
  endsAt: number;
  /** Local epoch ms of the Mac's last answer. */
  answeredAt: number;
  /** What the Mac last said about its lid. */
  lid?: Lid;
};

export type ControllerState = {
  /** Null until the first answer, and after a failed request. Never guessed. */
  status: MacStatus | null;
  /** Local epoch ms of the last answer behind `status`. */
  checkedAt: number | null;
  /** Seconds left on the hold, counted down locally; 0 when not held. */
  holdSecondsLeft: number;
  /** Local epoch ms when the hold ends; null when not held. */
  holdEndsAt: number | null;
  /** A session is showing, but the Mac has not confirmed it lately. */
  stale: boolean;
  /** The session that was running when the Mac stopped answering. */
  lost: LostSession | null;
  /** The Mac allowed less time than the last action asked for. */
  limited: boolean;
  busy: ActionName | null;
  /** Can be set together with `status`: the action failed, then status was re-read. */
  error: RelayError | null;
};

export type Controller = ControllerState & {
  refresh(): Promise<void>;
  /** A quiet re-read that never blocks or overwrites an action. */
  poll(): Promise<void>;
  hold(minutes: number, keepDisplayOn: boolean): Promise<void>;
  extend(minutes: number): Promise<void>;
  setEnd(remainingSeconds: number): Promise<void>;
  setLid(on: boolean): Promise<void>;
  release(): Promise<void>;
};
