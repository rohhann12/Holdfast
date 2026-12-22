import { curve, type Point, strands, toPath } from '../lib/rope.ts';

type RopeProps = { points: Point[]; width: number; color?: string; round?: boolean };

/** Colors come from the --rope-* custom properties of the surrounding field. */
export function Rope({ points, width, color = 'var(--rope-live)', round }: RopeProps) {
  const path = toPath(points);
  const cap = round ? 'round' : 'butt';
  return (
    <g fill="none">
      <path d={path} stroke="var(--outline)" strokeWidth={width + width * 0.38} strokeLinecap={cap} />
      <path d={path} stroke={color} strokeWidth={width} strokeLinecap={cap} />
      <path d={strands(points, width)} stroke="var(--strand)" strokeWidth={width * 0.14} />
    </g>
  );
}

type KnotProps = { x: number; y: number; scale?: number; color: string; angle?: number };

export function Knot({ x, y, scale = 1, color, angle = 0 }: KnotProps) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${angle}) scale(${scale})`}>
      <rect x={-8} y={-13} width={16} height={26} rx={7} fill={color} stroke="var(--outline)" strokeWidth={2.5} />
      <path d="M-7 -1L7 -7M-7 7L7 1" stroke="var(--strand)" strokeWidth={2} />
    </g>
  );
}

export function Ring({ x, y, r = 21 }: { x: number; y: number; r?: number }) {
  return (
    <g fill="none">
      <circle cx={x} cy={y} r={r} stroke="var(--outline)" strokeWidth={r * 0.476} />
      <circle cx={x} cy={y} r={r} stroke="var(--accent)" strokeWidth={r * 0.238} />
    </g>
  );
}

const CENTER = 42;
const ROPE = 13;
const START = 26;
const END = 42;
export const KNOT_LINE_HEIGHT = 104;

export const lineX = (width: number, fraction: number) => START + (width - START - END) * fraction;
export const lineFraction = (width: number, x: number) => (x - START) / (width - START - END);
/** Height of the rope where it leaves the line on either side. */
export const lineEdgeY = (sag: number) => CENTER - sag / 2;

type KnotLineProps = { width: number; labels: string[]; active?: number; fraction: number; sag: number };

/** The app's session line: one knot per label and a ring marking the current place. */
export function KnotLine({ width, labels, active, fraction, sag }: KnotLineProps) {
  const y = (x: number) => CENTER + sag * 4 * (x / width) * (1 - x / width) - sag / 2;
  const ringX = lineX(width, fraction);
  const live = curve(-10, ringX, y);
  return (
    <svg width={width} height={KNOT_LINE_HEIGHT} viewBox={`0 0 ${width} ${KNOT_LINE_HEIGHT}`} aria-hidden="true">
      <Rope points={curve(-10, width + 10, y)} width={ROPE} color="var(--rope-rest)" />
      <path d={toPath(live)} stroke="var(--rope-live)" strokeWidth={ROPE} fill="none" />
      <path d={strands(live, ROPE)} stroke="var(--strand)" strokeWidth={ROPE * 0.14} fill="none" />
      {labels.map((label, i) => {
        const at = (i + 1) / labels.length;
        const x = lineX(width, at);
        return <Knot key={label} x={x} y={y(x)} color={at <= fraction + 0.001 ? 'var(--rope-live)' : 'var(--rope-rest)'} />;
      })}
      <Ring x={ringX} y={y(ringX)} />
      {labels.map((label, i) => (
        <text
          key={label}
          x={lineX(width, (i + 1) / labels.length)}
          y={97}
          textAnchor="middle"
          className="knot-label"
          fill={i === active ? 'var(--text)' : 'var(--muted)'}
        >
          {label}
        </text>
      ))}
    </svg>
  );
}

/** The app's offline picture: the rope has parted. */
export function PartedRope({ width = 1440, height = 190 }: { width?: number; height?: number }) {
  const rope = 26;
  const gap = Math.min(110, width * 0.13);
  const left = width / 2 - gap;
  const right = width / 2 + gap;
  const droop = (t: number) => 46 + 70 * t * t * t;
  const fray = (x: number, side: 1 | -1) =>
    [-0.9, 0.15, 1.1].map((spread) =>
      curve(0, 1, (t) => droop(1) + spread * 20 * t + 14 * t * t, 0.1).map(
        ([t, y]) => [x + side * (3 + 40 * t), y] as const,
      ),
    );
  return (
    <svg className="bleed" viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
      {[...fray(left, 1), ...fray(right, -1)].map((points, i) => (
        <g key={i} fill="none" strokeLinecap="round">
          <path d={toPath(points)} stroke="var(--outline)" strokeWidth={14} />
          <path d={toPath(points)} stroke="var(--rope-live)" strokeWidth={7} />
        </g>
      ))}
      <Rope points={curve(-20, left, (x) => droop(Math.max(0, x) / left))} width={rope} />
      <Rope points={curve(right, width + 20, (x) => droop(Math.max(0, width - x) / (width - right)))} width={rope} />
      {[left, right].map((x) => (
        <rect key={x} x={x - 10} y={droop(1) - 21} width={20} height={42} rx={6} fill="var(--accent)" stroke="var(--outline)" strokeWidth={3.5} />
      ))}
    </svg>
  );
}
