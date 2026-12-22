/** The rope geometry of the Holdfast phone app (HoldfastMobile/src/ui/geometry.ts), so both draw the same rope. */
export type Point = readonly [x: number, y: number];

export const STOPS = [15, 30, 60, 120, 240, 480];
export const STOP_LABELS = ['15m', '30m', '1h', '2h', '4h', '8h'];

/** Where `minutes` sits on a line with evenly spaced stops, from 0 (none left) to 1 (the last stop). */
export function fractionOf(minutes: number): number {
  let from = 0;
  for (let i = 0; i < STOPS.length; i++) {
    if (minutes <= STOPS[i]) return (i + Math.max(0, minutes - from) / (STOPS[i] - from)) / STOPS.length;
    from = STOPS[i];
  }
  return 1;
}

export function nearestStop(fraction: number): number {
  const index = Math.round(fraction * STOPS.length) - 1;
  return STOPS[Math.min(STOPS.length - 1, Math.max(0, index))];
}

/** The time at a place on the line, on the grid the phone app uses: 5 minutes, or 15 above four hours. */
export function minutesAt(fraction: number): number {
  const place = Math.min(1, Math.max(0, fraction)) * STOPS.length;
  const i = Math.min(STOPS.length - 1, Math.floor(place));
  const from = STOPS[i - 1] ?? 0;
  const minutes = from + (place - i) * (STOPS[i] - from);
  const grid = minutes > 240 ? 15 : 5;
  return Math.max(5, Math.round(minutes / grid) * grid);
}

export function curve(from: number, to: number, y: (x: number) => number, step = 5): Point[] {
  const count = Math.max(2, Math.ceil(Math.abs(to - from) / step));
  return Array.from({ length: count + 1 }, (_, i) => {
    const x = from + ((to - from) * i) / count;
    return [x, y(x)] as const;
  });
}

const round = (value: number) => Math.round(value * 10) / 10;

export function toPath(points: Point[]): string {
  return points.map(([x, y], i) => `${i ? 'L' : 'M'}${round(x)} ${round(y)}`).join('');
}

/** The slanted marks between the strands of a laid rope, as one path. */
export function strands(points: Point[], width: number, gap = width * 0.72): string {
  const half = width / 2;
  let path = '';
  let next = gap / 2;
  let walked = 0;
  for (let i = 1; i < points.length; i++) {
    const [x0, y0] = points[i - 1];
    const [x1, y1] = points[i];
    const length = Math.hypot(x1 - x0, y1 - y0);
    if (!length) continue;
    const tx = (x1 - x0) / length;
    const ty = (y1 - y0) / length;
    while (next <= walked + length) {
      const along = next - walked;
      const x = x0 + tx * along;
      const y = y0 + ty * along;
      const lean = half * 0.55;
      path +=
        `M${round(x - ty * half - tx * lean)} ${round(y + tx * half - ty * lean)}` +
        `L${round(x + ty * half + tx * lean)} ${round(y - tx * half + ty * lean)}`;
      next += gap;
    }
    walked += length;
  }
  return path;
}

/**
 * A rope between two places. `leave` and `arrive` are the slopes that carry on the rope drawn at either end;
 * `slack` runs from 0 (tight) to 1.
 */
export function hang(slack: number, [x0, y0]: Point, [x1, y1]: Point, leave: number, arrive: number): Point[] {
  const reach = (x1 - x0) / 3;
  const droop = slack * Math.max(0, x1 - x0 - 140) * 0.24;
  const count = Math.max(8, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 5));
  return Array.from({ length: count + 1 }, (_, i) => {
    const t = i / count;
    const u = 1 - t;
    const a = u * u * u;
    const b = 3 * u * u * t;
    const c = 3 * u * t * t;
    const d = t * t * t;
    return [
      a * x0 + b * (x0 + reach) + c * (x1 - reach) + d * x1,
      a * y0 + b * (y0 + leave * reach + droop) + c * (y1 - arrive * reach + droop) + d * y1,
    ] as const;
  });
}
