/// <reference types="jest" />
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ComponentProps } from 'react';
import { Alert } from 'react-native';

import { type Controller, type Lid, type MacStatus, RelayError } from '../../core/types';
import { formatAgo, formatClock, formatLastSeen, spokenDuration } from '../format';
import { curve, fractionOf, LONG_STOPS, nearestStop, STOPS, strands } from '../geometry';
import { HomeScreen } from '../HomeScreen';
import { PairingFlow } from '../PairingFlow';
import { lineX } from '../Rope';
import { useTheme } from '../theme';

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../motion', () => ({
  useSpring: (target: number) => target,
  useReduceMotion: () => true,
}));
jest.mock('expo-camera', () => ({
  CameraView: () => null,
  useCameraPermissions: () => [null, jest.fn()],
}));

function controller(overrides: Partial<Controller> = {}): Controller {
  return {
    status: null,
    checkedAt: null,
    holdSecondsLeft: 0,
    holdEndsAt: null,
    stale: false,
    lost: null,
    limited: false,
    busy: null,
    error: null,
    refresh: jest.fn(),
    poll: jest.fn(),
    hold: jest.fn(),
    extend: jest.fn(),
    setEnd: jest.fn(),
    setLid: jest.fn(),
    release: jest.fn(),
    ...overrides,
  };
}

const home = (state: Controller, demo = false) => (
  <HomeScreen
    controller={state}
    name="Test Mac"
    demo={demo}
    onOpenMacs={jest.fn()}
    onPairAgain={jest.fn()}
    onForget={jest.fn()}
  />
);

function Pairing({ available, onPair }: Pick<ComponentProps<typeof PairingFlow>, 'available' | 'onPair'>) {
  return <PairingFlow available={available} onPair={onPair} width={390} theme={useTheme()} />;
}

const IDLE = { held: false, remainingSeconds: 0, keepDisplayOn: false, available: true };

test('a running session can be extended and ended', async () => {
  const state = controller({
    status: { held: true, remainingSeconds: 3600, keepDisplayOn: false, available: true },
    holdSecondsLeft: 3599,
  });
  await render(home(state));
  expect(screen.getByLabelText('59 minutes left')).toBeTruthy();
  await fireEvent.press(screen.getByText('+15m'));
  expect(state.extend).toHaveBeenCalledWith(15);
  await fireEvent.press(screen.getByText('End session'));
  expect(state.release).toHaveBeenCalled();
});

test('an offline Mac offers a check, never a wake or a session', async () => {
  const state = controller({ error: new RelayError('mac_offline', 'Offline.') });
  await render(home(state));
  expect(screen.getByText('Your Mac is offline or asleep')).toBeTruthy();
  expect(screen.queryByText(/wake/i)).toBeNull();
  expect(screen.queryByText('End session')).toBeNull();
  await fireEvent.press(screen.getByText('Check again'));
  expect(state.refresh).toHaveBeenCalled();
});

test('a removed phone is offered re-pair and forget', async () => {
  await render(home(controller({ error: new RelayError('unknown_device', 'Removed.') })));
  expect(screen.getByText('Pair again')).toBeTruthy();
  expect(screen.getByText('Forget this Mac')).toBeTruthy();
});

test('pairing is refused without secure storage', async () => {
  await render(<Pairing available={false} onPair={jest.fn()} />);
  expect(screen.getByText('Pair on your iPhone')).toBeTruthy();
  expect(screen.queryByText('Scan your Mac’s code')).toBeNull();
  expect(screen.queryByText('Paste the code text instead')).toBeNull();
});

test('pasted QR text then a 4-digit code pairs, and waits for Allow', async () => {
  const onPair = jest.fn((_qr, _code, options) => {
    options.onApprovalPending();
    return new Promise<void>(() => {});
  });
  await render(<Pairing available onPair={onPair} />);
  const qr = {
    holdfast: 2,
    relay: 'https://relay.example',
    id: '0123456789abcdef0123456789abcdef',
    name: 'Test Mac',
    secret: '00112233445566778899aabbccddeeff',
  };
  await fireEvent.press(screen.getByText('Paste the code text instead'));
  await fireEvent.changeText(screen.getByLabelText('Pasted QR text'), JSON.stringify(qr));
  await fireEvent.press(screen.getByText('Use pasted text'));
  await fireEvent.changeText(screen.getByLabelText('Pairing code'), '48a21');
  expect(onPair).toHaveBeenCalledTimes(1);
  expect(onPair.mock.calls[0][1]).toBe('4821');
  expect(screen.getByText('Click Allow on your Mac')).toBeTruthy();
  await fireEvent.press(screen.getByText('Cancel'));
  expect(onPair.mock.calls[0][2].signal.aborted).toBe(true);
});

test('an idle Mac starts a session of the chosen length', async () => {
  const state = controller({ status: IDLE });
  await render(home(state));
  await fireEvent(screen.getByLabelText('Session length'), 'accessibilityAction', {
    nativeEvent: { actionName: 'increment' },
  });
  await fireEvent.press(screen.getByLabelText('Keep awake for 2 hours'));
  expect(state.hold).toHaveBeenCalledWith(120, false);
});

test('the screen switch changes what a new session asks for', async () => {
  const state = controller({ status: IDLE });
  await render(home(state));
  const toggle = () => screen.getByRole('switch', { name: 'Keep the screen on too' });
  expect(toggle()).not.toBeChecked();
  expect(screen.getByText('Off')).toBeTruthy();
  await fireEvent.press(screen.getByText('Keep the screen on too'));
  expect(toggle()).toBeChecked();
  expect(screen.getByText('On')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('Keep awake for 1 hour'));
  expect(state.hold).toHaveBeenLastCalledWith(60, true);
  await fireEvent.press(toggle());
  expect(toggle()).not.toBeChecked();
  await fireEvent.press(screen.getByLabelText('Keep awake for 1 hour'));
  expect(state.hold).toHaveBeenLastCalledWith(60, false);
});

test('a session that runs out asks the Mac instead of assuming', async () => {
  const state = controller({ status: { ...IDLE, held: true, remainingSeconds: 1 }, holdSecondsLeft: 0 });
  await render(home(state));
  expect(state.refresh).toHaveBeenCalledTimes(1);
});

test('an action that failed is shown next to the current status', async () => {
  const error = new RelayError('not_held', 'There is no session to extend.');
  await render(home(controller({ status: IDLE, error })));
  expect(screen.getByText('There is no session to extend.')).toBeTruthy();
});

test('the demo is labelled, and a real Mac is not', async () => {
  await render(home(controller({ status: IDLE }), true));
  expect(screen.getByText(/Nothing is sent to a Mac/)).toBeTruthy();
  await screen.rerender(home(controller({ status: IDLE })));
  expect(screen.queryByText(/Nothing is sent to a Mac/)).toBeNull();
});

test('a locked Mac says where to unlock it and sells nothing', async () => {
  await render(home(controller({ error: new RelayError('remote_locked', 'Locked.') })));
  expect(screen.getByText('Remote control is locked on your Mac')).toBeTruthy();
  expect(screen.queryByText(/buy|upgrade|price|subscribe/i)).toBeNull();
});

test('stops are evenly spaced and time between them is interpolated', () => {
  expect(fractionOf(0)).toBe(0);
  expect(fractionOf(480)).toBe(1);
  expect(fractionOf(600)).toBe(1);
  expect(fractionOf(90)).toBeCloseTo(3.5 / 6);
  for (const stop of STOPS) expect(nearestStop(fractionOf(stop))).toBe(stop);
  expect(nearestStop(-1)).toBe(15);
  expect(nearestStop(2)).toBe(480);
});

test('rope strands follow the whole curve', () => {
  const marks = strands(curve(0, 100, () => 10), 10, 10).match(/M/g);
  expect(marks).toHaveLength(10);
});

test('durations and last-seen times read naturally', () => {
  expect(spokenDuration(5400)).toBe('1 hour 30 minutes');
  expect(spokenDuration(30)).toBe('less than a minute');
  const noon = new Date(2026, 11, 22, 12).getTime();
  expect(formatLastSeen(noon, noon + 60000)).toMatch(/^Last seen at /);
  expect(formatLastSeen(noon, noon + 86400000)).toMatch(/22/);
});

describe('changing the end of a running session', () => {
  const END = new Date(2026, 11, 22, 12).getTime();
  const LENGTH = lineX(520, 1) - lineX(520, 0);
  const at = (hours: number) => fractionOf(hours * 60, LONG_STOPS);
  const session = (hours: number, more: Partial<MacStatus> = {}, state: Partial<Controller> = {}) =>
    controller({
      status: {
        held: true, remainingSeconds: hours * 3600, keepDisplayOn: false, available: true,
        power: 'ac', maxSeconds: 86400, cutByBattery: false, ...more,
      },
      holdSecondsLeft: hours * 3600,
      holdEndsAt: END,
      ...state,
    });
  const rope = () => screen.getByLabelText('Session end');
  const touch = (x: number) => ({ nativeEvent: { pageX: x, pageY: 300 } });
  const grab = () => fireEvent(rope(), 'responderGrant', touch(200));
  /** Moves the ring by the distance between two times. */
  const move = (from: number, to: number) =>
    fireEvent(rope(), 'responderMove', touch(200 + (at(to) - at(from)) * LENGTH));
  const release = () => fireEvent(rope(), 'responderRelease', touch(0));

  test('shows the new end while pulling back, and sends it once on release', async () => {
    const state = session(2);
    await render(home(state));
    await grab();
    expect(screen.getByText('No change')).toBeTruthy();
    await move(2, 1);
    expect(screen.getByText(`New end: ${formatClock(END - 3600000)}`)).toBeTruthy();
    expect(screen.getByLabelText('1 hour chosen')).toBeTruthy();
    expect(screen.getByText('1 hour less')).toBeTruthy();
    expect(state.setEnd).not.toHaveBeenCalled();
    await release();
    expect(state.setEnd).toHaveBeenCalledTimes(1);
    expect(state.setEnd).toHaveBeenCalledWith(3600);
  });

  test('a touch without a pull, or a pull that returns, sends nothing', async () => {
    const state = session(2);
    await render(home(state));
    await grab();
    await release();
    await grab();
    await move(2, 4);
    await move(2, 2);
    await release();
    expect(state.setEnd).not.toHaveBeenCalled();
  });

  test('the area around the rope does not take a pull the rope already has', async () => {
    await render(home(session(2)));
    let around = rope().parent!;
    while (!around.props.onMoveShouldSetResponder) around = around.parent!;
    const wants = () => around.props.onMoveShouldSetResponder(touch(600));
    expect(wants()).toBe(true);
    await grab();
    expect(wants()).toBe(false);
    await release();
    expect(wants()).toBe(true);
  });

  test('pulling to nothing stops at five minutes and never ends the session', async () => {
    const state = session(1);
    await render(home(state));
    await grab();
    await fireEvent(rope(), 'responderMove', touch(-5000));
    expect(screen.getByText(/5 minutes is the shortest/)).toBeTruthy();
    await release();
    expect(state.setEnd).toHaveBeenCalledWith(300);
    expect(state.release).not.toHaveBeenCalled();
  });

  test('a change on the Mac mid-drag does not move the choice', async () => {
    const state = session(2);
    await render(home(state));
    await grab();
    await move(2, 1);
    const changed = session(4, {}, { setEnd: state.setEnd, holdEndsAt: END + 7200000 });
    await screen.rerender(home(changed));
    expect(screen.getByLabelText('1 hour chosen')).toBeTruthy();
    expect(screen.getByText(`New end: ${formatClock(END - 3600000)}`)).toBeTruthy();
    expect(screen.getByText('3 hours less')).toBeTruthy();
    await release();
    expect(state.setEnd).toHaveBeenCalledWith(3600);
  });

  test('unplugging mid-drag lowers the limit under the finger', async () => {
    const state = session(2);
    await render(home(state));
    await grab();
    await move(2, 12);
    expect(screen.getByLabelText('12 hours chosen')).toBeTruthy();
    await screen.rerender(home(session(2, { power: 'battery', maxSeconds: 28800 }, { setEnd: state.setEnd })));
    expect(screen.getByLabelText('8 hours chosen')).toBeTruthy();
    expect(screen.getByText('Plug in your Mac for more than 8 hours.')).toBeTruthy();
    await release();
    expect(state.setEnd).toHaveBeenCalledWith(28800);
  });

  test('a session that ends on the Mac mid-drag sends nothing', async () => {
    const state = session(2);
    await render(home(state));
    await grab();
    await move(2, 1);
    await screen.rerender(home(controller({ status: IDLE, setEnd: state.setEnd })));
    expect(screen.queryByLabelText('Session end')).toBeNull();
    expect(state.setEnd).not.toHaveBeenCalled();
  });

  test('VoiceOver swipes choose a time and send it once they stop', async () => {
    jest.useFakeTimers();
    try {
      const state = session(1);
      await render(home(state));
      const swipe = (actionName: string) =>
        fireEvent(rope(), 'accessibilityAction', { nativeEvent: { actionName } });
      await swipe('decrement');
      await swipe('decrement');
      expect(rope().props.accessibilityValue.text).toMatch(/30 minutes left/);
      expect(state.setEnd).not.toHaveBeenCalled();
      await act(async () => { await jest.advanceTimersByTimeAsync(1300); });
      expect(state.setEnd).toHaveBeenCalledTimes(1);
      expect(state.setEnd).toHaveBeenCalledWith(1800);
    } finally {
      jest.useRealTimers();
    }
  });

  test('a button takes 15 minutes off, but not below five', async () => {
    const state = session(1);
    await render(home(state));
    await fireEvent.press(screen.getByLabelText('Remove 15 minutes'));
    expect(state.setEnd).toHaveBeenCalledWith(2700);
    await screen.rerender(home(session(0.25)));
    expect(screen.getByLabelText('Remove 15 minutes')).toBeDisabled();
  });

  const ADDS = ['Add 15 minutes', 'Add 30 minutes', 'Add 1 hour'];
  const REMOVE = 'Remove 15 minutes';
  const part = (name: string) => screen.getByRole('button', { name });

  test('four time controls each ask for their own change', async () => {
    const state = session(2);
    await render(home(state));
    for (const label of ['−15m', '+15m', '+30m', '+1h']) expect(screen.getByText(label)).toBeTruthy();
    for (const name of ADDS) await fireEvent.press(part(name));
    expect(jest.mocked(state.extend).mock.calls).toEqual([[15], [30], [60]]);
    expect(state.setEnd).not.toHaveBeenCalled();
    await fireEvent.press(part(REMOVE));
    expect(jest.mocked(state.setEnd).mock.calls).toEqual([[6300]]);
    expect(state.extend).toHaveBeenCalledTimes(3);
  });

  test('an older Mac gets the three ways to add time', async () => {
    const state = controller({
      status: { ...IDLE, held: true, remainingSeconds: 3600 }, holdSecondsLeft: 3600, holdEndsAt: END,
    });
    await render(home(state));
    expect(screen.queryByText('−15m')).toBeNull();
    for (const name of ADDS) await fireEvent.press(part(name));
    expect(jest.mocked(state.extend).mock.calls).toEqual([[15], [30], [60]]);
  });

  test('time cannot be added at the limit, nor taken off near the minimum', async () => {
    const left = (seconds: number, more: Partial<MacStatus> = {}) =>
      home(session(2, more, { holdSecondsLeft: seconds }));
    const battery = { power: 'battery', maxSeconds: 28800 } as const;
    await render(left(28800, battery));
    for (const name of ADDS) expect(part(name)).toBeDisabled();
    expect(part(REMOVE)).toBeEnabled();
    expect(screen.getByText('Plug in your Mac for more than 8 hours.')).toBeTruthy();
    await screen.rerender(left(28740, battery));
    for (const name of ADDS) expect(part(name)).toBeEnabled();
    await screen.rerender(left(86400));
    for (const name of ADDS) expect(part(name)).toBeDisabled();
    expect(screen.getByText('24 hours is the longest session.')).toBeTruthy();
    await screen.rerender(left(1200));
    expect(part(REMOVE)).toBeEnabled();
    await screen.rerender(left(1199));
    expect(part(REMOVE)).toBeDisabled();
    for (const name of ADDS) expect(part(name)).toBeEnabled();
  });

  test('the time controls wait for a request, but not for a finger on the rope', async () => {
    await render(home(session(2)));
    await grab();
    await move(2, 1);
    for (const name of [REMOVE, ...ADDS]) expect(part(name)).toBeEnabled();
    await screen.rerender(home(session(2, {}, { busy: 'extend' })));
    for (const name of [REMOVE, ...ADDS]) expect(part(name)).toBeDisabled();
  });

  test('says when the Mac cut or limited the session', async () => {
    const battery = { power: 'battery', maxSeconds: 28800 } as const;
    await render(home(session(8, { ...battery, cutByBattery: true })));
    expect(screen.getByText('Mac unplugged, so this was cut to 8 hours.')).toBeTruthy();
    await screen.rerender(home(session(8, battery)));
    expect(screen.getByText('Plug in your Mac for more than 8 hours.')).toBeTruthy();
    await screen.rerender(home(session(8, battery, { limited: true })));
    expect(screen.getByText('Set to 8 hours. Plug in your Mac for more than 8 hours.')).toBeTruthy();
  });

  test('warns, without blocking, when the end is dragged past the battery', async () => {
    const battery = { power: 'battery', maxSeconds: 28800, batteryPercent: 40, batterySeconds: 3 * 3600 } as const;
    const state = session(2, battery, { checkedAt: END - 7200000 });
    await render(home(state));
    expect(screen.getByText(/^Battery should last until about /)).toBeTruthy();
    await grab();
    await move(2, 4);
    expect(screen.getByText(/^2 hours more\. Battery will probably run out first, about /)).toBeTruthy();
    await release();
    expect(state.setEnd).toHaveBeenCalledWith(4 * 3600);
  });

  test('a running session that outlasts the battery is flagged and left alone', async () => {
    const battery = { power: 'battery', maxSeconds: 28800, batteryPercent: 20, batterySeconds: 3600 } as const;
    const state = session(4, { ...battery, cutByBattery: true }, { checkedAt: END - 4 * 3600000 });
    await render(home(state));
    expect(screen.getByText(/cut to 8 hours\. Battery will probably run out first, about /)).toBeTruthy();
    expect(rope().props.accessibilityValue.text).toMatch(/battery will probably run out first$/);
    expect(screen.getByLabelText('4 hours left')).toBeTruthy();
    expect(state.setEnd).not.toHaveBeenCalled();
    expect(state.release).not.toHaveBeenCalled();
  });

  test('an older Mac can be extended but not dragged', async () => {
    const state = controller({
      status: { ...IDLE, held: true, remainingSeconds: 3600 }, holdSecondsLeft: 3600, holdEndsAt: END,
    });
    await render(home(state));
    expect(screen.queryByLabelText('Session end')).toBeNull();
    expect(screen.queryByLabelText('Remove 15 minutes')).toBeNull();
    expect(screen.queryByText('24h')).toBeNull();
    expect(screen.getByLabelText('Add 30 minutes')).toBeTruthy();
  });
});

test('sessions over 8 hours are offered only while the Mac is plugged in', async () => {
  const longest = async (state: Controller) => {
    await screen.rerender(home(state));
    for (let i = 0; i < 9; i++) {
      await fireEvent(screen.getByLabelText('Session length'), 'accessibilityAction', {
        nativeEvent: { actionName: 'increment' },
      });
    }
  };
  const ac = { ...IDLE, power: 'ac', maxSeconds: 86400, cutByBattery: false } as const;
  const battery = { ...ac, power: 'battery', maxSeconds: 28800 } as const;
  await render(home(controller({ status: battery })));
  await longest(controller({ status: battery }));
  expect(screen.getByLabelText('Keep awake for 8 hours')).toBeTruthy();
  expect(screen.getByText('Plug in your Mac for more than 8 hours.')).toBeTruthy();
  const plugged = controller({ status: ac });
  await longest(plugged);
  await fireEvent.press(screen.getByLabelText('Keep awake for 24 hours'));
  expect(plugged.hold).toHaveBeenCalledWith(1440, false);
  await screen.rerender(home(controller({ status: battery })));
  expect(screen.getByLabelText('Keep awake for 8 hours')).toBeTruthy();
});

test('a session longer than the battery can still be started', async () => {
  const status = {
    ...IDLE, power: 'battery', maxSeconds: 28800, cutByBattery: false, batteryPercent: 30, batterySeconds: 5400,
  } as const;
  const state = controller({ status, checkedAt: Date.now() });
  await render(home(state));
  expect(screen.getByText(/^Battery should last until about /)).toBeTruthy();
  await fireEvent(screen.getByLabelText('Session length'), 'accessibilityAction', {
    nativeEvent: { actionName: 'increment' },
  });
  expect(screen.getByText(/^Battery will probably run out first, about /)).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('Keep awake for 2 hours'));
  expect(state.hold).toHaveBeenCalledWith(120, false);
});

test('a Mac with no estimate yet shows its charge and no time', async () => {
  const status = { ...IDLE, power: 'battery', maxSeconds: 28800, cutByBattery: false, batteryPercent: 16 } as const;
  await render(home(controller({ status, checkedAt: Date.now() })));
  expect(screen.getByText('Battery at 16%, no estimate yet.')).toBeTruthy();
  expect(screen.queryByText(/about \d/)).toBeNull();
});

describe('a Mac that goes quiet during a session', () => {
  const noon = new Date(2026, 11, 22, 12).getTime();
  const lost = { endsAt: noon + 3600000, answeredAt: noon };

  test('is reported with when it was last seen, and no countdown', async () => {
    jest.spyOn(Date, 'now').mockReturnValue(noon + 6 * 60000);
    await render(home(controller({ error: new RelayError('mac_offline', 'x', { lastSeen: noon / 1000 + 20 }), lost })));
    expect(screen.getByText('Your Mac stopped answering')).toBeTruthy();
    expect(screen.getByText(new RegExp(`due to stay awake until ${formatClock(lost.endsAt)}`))).toBeTruthy();
    expect(screen.getByText(/^Last seen at .*, 5 minutes ago$/)).toBeTruthy();
    expect(screen.queryByRole('timer')).toBeNull();
    expect(screen.queryByText('End session')).toBeNull();
    jest.restoreAllMocks();
  });

  test('blames the connection when this phone may be the one offline', async () => {
    await render(home(controller({ error: new RelayError('network', 'x'), lost })));
    expect(screen.getByText('Can’t reach your Mac')).toBeTruthy();
    expect(screen.queryByText('Your Mac stopped answering')).toBeNull();
  });

  test('stops looking healthy before it is given up on', async () => {
    const state = controller({
      status: { held: true, remainingSeconds: 3600, keepDisplayOn: false, available: true },
      holdSecondsLeft: 3570, holdEndsAt: lost.endsAt, checkedAt: noon, stale: true,
    });
    await render(home(state));
    expect(screen.getByText('No answer from your Mac')).toBeTruthy();
    expect(screen.getByText('Not answering')).toBeTruthy();
    expect(screen.getByText(/^Last answer at .* isn’t confirmed\.$/)).toBeTruthy();
    expect(screen.queryByText(/^Awake until/)).toBeNull();
    expect(screen.getByLabelText('59 minutes left, not confirmed')).toBeTruthy();
  });
});

describe('the lid', () => {
  const SLEEPS = /^Closing the lid, choosing Sleep or a low battery still puts it to sleep\./;
  const lidSwitch = () => screen.getByRole('switch', { name: 'Keep going with the lid closed' });
  const during = (lid?: Lid, more: Partial<Controller> = {}) =>
    controller({
      status: { held: true, remainingSeconds: 3600, keepDisplayOn: false, available: true, lid },
      holdSecondsLeft: 3600, holdEndsAt: 3600000, checkedAt: 0, ...more,
    });

  test('can be closed only once the Mac says macOS accepted it', async () => {
    const { rerender } = await render(home(during({ closed: false, mode: 'active' })));
    expect(screen.getByText('You can close the lid now.')).toBeTruthy();
    expect(lidSwitch()).toBeChecked();
    for (const mode of ['setup', 'off', 'ready', 'starting', 'stopped'] as const) {
      await rerender(home(during({ closed: false, mode })));
      expect(screen.queryByText(/You can close the lid now/)).toBeNull();
    }
    await rerender(home(during()));
    expect(screen.getByText(SLEEPS)).toBeTruthy();
    expect(screen.queryByRole('switch')).toBeNull();
  });

  test('is not promised once the Mac goes quiet', async () => {
    await render(home(during({ closed: true, mode: 'active' }, { stale: true })));
    expect(screen.queryByText(/still awake/)).toBeNull();
    expect(screen.getByText('On at the last answer, but not confirmed now.')).toBeTruthy();
  });

  test('is shown closed while the Mac keeps going', async () => {
    await render(home(during({ closed: true, mode: 'active' })));
    expect(screen.getByText('Online, lid closed, held awake')).toBeTruthy();
    expect(screen.getByText('The lid is closed. Your Mac is still awake.')).toBeTruthy();
  });

  test('is switched from the phone, with and without a session', async () => {
    const running = during({ closed: false, mode: 'off' });
    const { rerender } = await render(home(running));
    expect(lidSwitch()).not.toBeChecked();
    expect(screen.getByText('Closing the lid puts it to sleep.')).toBeTruthy();
    await fireEvent.press(lidSwitch());
    expect(running.setLid).toHaveBeenCalledWith(true);

    const idle = controller({ status: { ...IDLE, lid: { closed: false, mode: 'ready' } } });
    await rerender(home(idle));
    expect(screen.getByText('Keep it open until the session has started.')).toBeTruthy();
    await fireEvent.press(lidSwitch());
    expect(idle.setLid).toHaveBeenCalledWith(false);
  });

  test.each([
    ['Keep going with the lid closed', 'Turn off', 'setLid'],
    ['End session', 'End session', 'release'],
  ] as const)('asks before “%s” would put a closed Mac to sleep', async (control, confirm, action) => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const open = during({ closed: false, mode: 'active' });
    const { rerender } = await render(home(open));
    await fireEvent.press(screen.getByText(control));
    expect(open[action]).toHaveBeenCalledTimes(1);
    expect(alert).not.toHaveBeenCalled();

    const closed = during({ closed: true, mode: 'active' });
    await rerender(home(closed));
    await fireEvent.press(screen.getByText(control));
    expect(closed[action]).not.toHaveBeenCalled();
    expect(alert).toHaveBeenCalledWith(expect.any(String), expect.stringContaining('will go to sleep'), expect.any(Array));
    alert.mock.calls[0][2]!.find(({ text }) => text === confirm)!.onPress!();
    expect(closed[action]).toHaveBeenCalledTimes(1);
    alert.mockRestore();
  });

  test('keeps the last confirmed setting while the Mac is asked', async () => {
    const state = during({ closed: false, mode: 'off' }, { busy: 'setLid' });
    await render(home(state));
    expect(screen.getByText('Asking…')).toBeTruthy();
    expect(lidSwitch()).not.toBeChecked();
    await fireEvent.press(lidSwitch());
    expect(state.setLid).not.toHaveBeenCalled();
  });

  test('sends a first-time user to the Mac', async () => {
    const { rerender } = await render(home(controller({ status: { ...IDLE, available: false, lid: { closed: false, mode: 'setup' } } })));
    expect(screen.getByText(/^An idle Mac can drop offline\..*in Holdfast on your Mac once\.$/)).toBeTruthy();
    await rerender(home(during({ closed: false, mode: 'setup' })));
    expect(screen.queryByRole('switch')).toBeNull();
    expect(screen.getByText(/in Holdfast on your Mac once\.$/)).toBeTruthy();
  });

  test.each([
    ['battery', /because the battery is low/],
    ['heat', /got too hot/],
    ['slept', /slept with the lid closed/],
    ['refused', /didn’t accept/],
    ['something_new', /^Closed-lid mode stopped\./],
  ])('says why it stopped: %s', async (stop, words) => {
    await render(home(during({ closed: false, mode: 'stopped', stop })));
    expect(screen.getByText(words)).toBeTruthy();
    expect(lidSwitch()).not.toBeChecked();
    expect(screen.getByText(/Closing the lid puts it to sleep\.$/)).toBeTruthy();
  });

  test('is read again soon while macOS is being asked', async () => {
    jest.useFakeTimers();
    const state = during({ closed: false, mode: 'starting' });
    await render(home(state));
    await act(async () => { jest.advanceTimersByTime(2000); });
    expect(state.poll).toHaveBeenCalledTimes(1);
    jest.useRealTimers();
  });

  test('is named as a reason for silence only when it was not covered', async () => {
    const error = new RelayError('mac_offline', 'x');
    const lost = { endsAt: 3600000, answeredAt: 0 };
    const { rerender } = await render(home(controller({ error, lost: { ...lost, lid: { closed: false, mode: 'off' } } })));
    expect(screen.getByText(/Closing the lid does that while closed-lid mode is off/)).toBeTruthy();
    await rerender(home(controller({ error, lost: { ...lost, lid: { closed: true, mode: 'active' } } })));
    expect(screen.getByText(/even with the lid closed, but it may be asleep or offline now/)).toBeTruthy();
  });
});

test('times since are counted in the largest sensible unit', () => {
  expect(formatAgo(0, 59000)).toBe('just now');
  expect(formatAgo(0, 61000)).toBe('1 minute ago');
  expect(formatAgo(0, 7200000)).toBe('2 hours ago');
  expect(formatAgo(0, 86400000 * 3)).toBe('3 days ago');
});
