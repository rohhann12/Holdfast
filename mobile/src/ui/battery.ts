import type { MacStatus } from '../core';
import { formatClock } from './format';
import { fractionOf, LONG_STOPS } from './geometry';

const ROUND_MS = 5 * 60000;

/** Only a Mac on battery has one. `endsAt` is macOS's own estimate; without it no time is ever shown. */
export type Battery = {
  endsAt: number | null;
  percent: number | null;
  /** Where the charge runs out on the rope. Null when that is past the longest session. */
  mark: number | null;
};

export function batteryOf(status: MacStatus | null, checkedAt: number | null): Battery | null {
  if (!status?.maxSeconds || status.power !== 'battery' || checkedAt === null) return null;
  const { batterySeconds, batteryPercent, maxSeconds } = status;
  if (batterySeconds === undefined) {
    return batteryPercent === undefined ? null : { endsAt: null, percent: batteryPercent, mark: null };
  }
  return {
    endsAt: checkedAt + batterySeconds * 1000,
    percent: batteryPercent ?? null,
    mark: batterySeconds < maxSeconds ? fractionOf(batterySeconds / 60, LONG_STOPS) : null,
  };
}

/** The charge will probably not last until `endsAt`. */
export const runsOutBefore = (battery: Battery | null, endsAt: number) =>
  battery !== null && battery.mark !== null && battery.endsAt !== null && endsAt > battery.endsAt;

const about = (epochMs: number) => `about ${formatClock(Math.round(epochMs / ROUND_MS) * ROUND_MS)}`;

export const runsOutNote = (battery: Battery) =>
  `Battery will probably run out first, ${about(battery.endsAt!)}.`;

/** What to say while the time shown is within the charge. Null when there is nothing to add. */
export function batteryNote(battery: Battery | null): string | null {
  if (!battery) return null;
  if (battery.endsAt === null) return `Battery at ${battery.percent}%, no estimate yet.`;
  return battery.mark === null ? null : `Battery should last until ${about(battery.endsAt)}.`;
}
