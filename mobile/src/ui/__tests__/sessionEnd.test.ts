import { fractionOf, LONG_STOPS, minutesAt } from '../geometry';
import { dragTo, stepFrom } from '../sessionEnd';

const HOUR = 3600;
const at = (seconds: number) => fractionOf(seconds / 60, LONG_STOPS);
/** Drags from `start` until the ring is at `target`. */
const pull = (start: number, target: number, maxSeconds = 24 * HOUR) =>
  dragTo({ startSeconds: start, moved: at(target) - at(start), maxSeconds });

it('turns every place on the line back into its time', () => {
  for (const minutes of [0, 7, 15, 45, 100, 480, 700, 1440]) {
    expect(minutesAt(fractionOf(minutes, LONG_STOPS), LONG_STOPS)).toBeCloseTo(minutes);
  }
});

it('shortens and lengthens on round times', () => {
  expect(pull(HOUR, 31 * 60)).toMatchObject({ seconds: 30 * 60, edge: null });
  expect(pull(HOUR, 118 * 60)).toMatchObject({ seconds: 2 * HOUR, edge: null });
  expect(pull(HOUR, 5 * HOUR + 400)).toMatchObject({ seconds: 5 * HOUR, edge: null });
  expect(pull(HOUR, 15 * HOUR)).toMatchObject({ seconds: 15 * HOUR, edge: null });
});

it('starts where the ring is and changes nothing until it is pulled', () => {
  const start = 47 * 60 + 12;
  expect(dragTo({ startSeconds: start, moved: 0, maxSeconds: 8 * HOUR })).toEqual({
    seconds: null, fraction: at(start), edge: null,
  });
  expect(dragTo({ startSeconds: start, moved: 0.01, maxSeconds: 8 * HOUR }).seconds).toBeNull();
});

it('never rounds against the direction of the pull', () => {
  for (let start = 330; start < 24 * HOUR; start += 431) {
    const back = dragTo({ startSeconds: start, moved: -0.016, maxSeconds: 24 * HOUR }).seconds!;
    const forward = dragTo({ startSeconds: start, moved: 0.016, maxSeconds: 24 * HOUR }).seconds!;
    expect(back).toBeLessThan(start);
    expect(back).toBeGreaterThanOrEqual(300);
    expect(forward).toBeGreaterThan(start);
    expect(forward).toBeLessThanOrEqual(24 * HOUR);
  }
});

it('stops at five minutes, however far it is pulled', () => {
  expect(dragTo({ startSeconds: HOUR, moved: -5, maxSeconds: 8 * HOUR })).toEqual({
    seconds: 300, fraction: at(300), edge: 'min',
  });
  expect(dragTo({ startSeconds: 120, moved: -5, maxSeconds: 8 * HOUR })).toEqual({
    seconds: null, fraction: at(120), edge: 'min',
  });
});

it('stops at what the Mac allows, and moves back when that drops mid-drag', () => {
  const drag = { startSeconds: HOUR, moved: at(12 * HOUR) - at(HOUR) };
  expect(dragTo({ ...drag, maxSeconds: 24 * HOUR })).toMatchObject({ seconds: 12 * HOUR, edge: null });
  expect(dragTo({ ...drag, maxSeconds: 8 * HOUR })).toEqual({
    seconds: 8 * HOUR, fraction: at(8 * HOUR), edge: 'max',
  });
});

it('steps to the next round time', () => {
  const max = 8 * HOUR;
  expect(stepFrom(47 * 60, 1, max)).toBe(60 * 60);
  expect(stepFrom(47 * 60, -1, max)).toBe(45 * 60);
  expect(stepFrom(12 * 60, -1, max)).toBe(10 * 60);
  expect(stepFrom(300, -1, max)).toBe(300);
  expect(stepFrom(120, -1, max)).toBe(120);
  expect(stepFrom(max, 1, max)).toBe(max);
  expect(stepFrom(max, 1, 24 * HOUR)).toBe(max + 900);
});
