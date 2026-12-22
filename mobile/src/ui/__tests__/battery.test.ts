import type { MacStatus } from '../../core';
import { batteryNote, batteryOf, runsOutBefore, runsOutNote } from '../battery';
import { formatClock } from '../format';
import { fractionOf, LONG_STOPS } from '../geometry';

const NOW = new Date(2026, 11, 23, 0, 0).getTime();
const HOUR = 3600;
const status = (more: Partial<MacStatus>): MacStatus => ({
  held: false, remainingSeconds: 0, keepDisplayOn: false, available: true,
  power: 'battery', maxSeconds: 8 * HOUR, cutByBattery: false, ...more,
});

it('marks where the charge should run out', () => {
  const battery = batteryOf(status({ batteryPercent: 40, batterySeconds: 3 * HOUR }), NOW)!;
  expect(battery).toEqual({
    endsAt: NOW + 3 * HOUR * 1000, percent: 40, mark: fractionOf(180, LONG_STOPS),
  });
  expect(runsOutBefore(battery, NOW + 3 * HOUR * 1000)).toBe(false);
  expect(runsOutBefore(battery, NOW + 3 * HOUR * 1000 + 1)).toBe(true);
});

it('rounds the time to five minutes and calls it about', () => {
  const battery = batteryOf(status({ batterySeconds: HOUR + 7 * 60 + 20 }), NOW)!;
  const clock = formatClock(new Date(2026, 11, 23, 1, 5).getTime());
  expect(runsOutNote(battery)).toBe(`Battery will probably run out first, about ${clock}.`);
  expect(batteryNote(battery)).toBe(`Battery should last until about ${clock}.`);
});

it('gives the charge, never a time, without an estimate', () => {
  const battery = batteryOf(status({ batteryPercent: 16 }), NOW)!;
  expect(battery).toEqual({ endsAt: null, percent: 16, mark: null });
  expect(batteryNote(battery)).toBe('Battery at 16%, no estimate yet.');
  expect(runsOutBefore(battery, NOW + 8 * HOUR * 1000)).toBe(false);
});

it('shows nothing when the charge outlasts the longest session', () => {
  const battery = batteryOf(status({ batteryPercent: 99, batterySeconds: 9 * HOUR }), NOW)!;
  expect(battery.mark).toBeNull();
  expect(batteryNote(battery)).toBeNull();
  expect(runsOutBefore(battery, NOW + 20 * HOUR * 1000)).toBe(false);
});

it.each([
  ['no answer yet', null],
  ['mains power', status({ power: 'ac', maxSeconds: 86400, batteryPercent: 50, batterySeconds: 60 })],
  ['a Mac from before the battery fields', status({})],
  ['a Mac from before limits', status({ power: undefined, maxSeconds: undefined, cutByBattery: undefined })],
])('has no battery to show with %s', (_, value) => {
  expect(batteryOf(value, NOW)).toBeNull();
});
