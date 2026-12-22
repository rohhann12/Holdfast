import { MIN_SECONDS } from '../core';
import { LONG_STOPS, fractionOf, minutesAt } from './geometry';

const COARSE_FROM_MINUTES = 240;

/** Dragged times land on 5 minutes, or 15 above four hours, the same as on the Mac. */
const gridAt = (minutes: number) => (minutes > COARSE_FROM_MINUTES ? 15 : 5);

type Drag = {
  /** Seconds left when the drag began. */
  startSeconds: number;
  /** How far the finger has moved along the line, as a share of its length. */
  moved: number;
  maxSeconds: number;
};

export type Edge = 'min' | 'max' | null;

export type DragResult = {
  /** Null when letting go here would change nothing. */
  seconds: number | null;
  /** Where the ring is. */
  fraction: number;
  edge: Edge;
};

/** Moves smaller than this put the session back where it was. */
const DEAD_ZONE = 0.015;

export function dragTo({ startSeconds, moved, maxSeconds }: Drag): DragResult {
  const at = (seconds: number) => fractionOf(seconds / 60, LONG_STOPS);
  const start = at(startSeconds);
  const floor = Math.min(MIN_SECONDS, startSeconds);
  const fraction = Math.min(at(maxSeconds), Math.max(at(floor), start + moved));
  if (start + moved < at(floor)) {
    return { seconds: startSeconds > MIN_SECONDS ? MIN_SECONDS : null, fraction, edge: 'min' };
  }
  if (start + moved > at(maxSeconds)) return { seconds: maxSeconds, fraction, edge: 'max' };
  if (Math.abs(moved) < DEAD_ZONE) return { seconds: null, fraction, edge: null };

  const minutes = minutesAt(fraction, LONG_STOPS);
  const grid = gridAt(minutes);
  let seconds = Math.round(minutes / grid) * grid * 60;
  // Rounding never turns a pull back into added time, or the other way round.
  if (moved < 0 && seconds >= startSeconds) seconds = Math.floor(minutes / grid) * grid * 60;
  if (moved > 0 && seconds <= startSeconds) seconds = Math.ceil(minutes / grid) * grid * 60;
  if (moved < 0 && startSeconds <= MIN_SECONDS) return { seconds: null, fraction, edge: 'min' };
  return { seconds: Math.min(maxSeconds, Math.max(MIN_SECONDS, seconds)), fraction, edge: null };
}

/** The next round time up or down, for VoiceOver swipes. */
export function stepFrom(seconds: number, direction: 1 | -1, maxSeconds: number): number {
  const minutes = seconds / 60;
  const step = direction > 0 ? (minutes < 30 ? 5 : 15) : minutes <= 30 ? 5 : 15;
  const next =
    direction > 0 ? (Math.floor(minutes / step) + 1) * step : (Math.ceil(minutes / step) - 1) * step;
  const floor = Math.min(MIN_SECONDS, seconds);
  return Math.min(maxSeconds, Math.max(floor, next * 60));
}
