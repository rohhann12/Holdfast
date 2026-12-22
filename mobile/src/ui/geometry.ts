export type Point = readonly [x: number, y: number];

/** For Macs that say how long a session may be. The last two need mains power. */
export const LONG_STOPS = [15, 30, 60, 120, 240, 480, 720, 1440];
export const STOPS = LONG_STOPS.slice(0, 6);

/** Where `minutes` sits on a line with evenly spaced stops, from 0 (none left) to 1 (the last stop). */
export function fractionOf(minutes: number, stops = STOPS): number {
  let from = 0;
  for (let i = 0; i < stops.length; i++) {
    if (minutes <= stops[i]) {
      return (i + Math.max(0, minutes - from) / (stops[i] - from)) / stops.length;
    }
    from = stops[i];
  }
  return 1;
}

/** The inverse of `fractionOf`. */
export function minutesAt(fraction: number, stops = STOPS): number {
  const along = Math.min(1, Math.max(0, fraction)) * stops.length;
  const index = Math.min(stops.length - 1, Math.floor(along));
  const from = index ? stops[index - 1] : 0;
  return from + (along - index) * (stops[index] - from);
}

/** How many knots of the long line lie at or before `fraction`. */
export const knotAt = (fraction: number) => Math.floor(fraction * LONG_STOPS.length + 0.001);

export function nearestStop(fraction: number, stops = STOPS): number {
  const index = Math.round(fraction * stops.length) - 1;
  return stops[Math.min(stops.length - 1, Math.max(0, index))];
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
