import type { ReactNode, Ref } from 'react';

import { curve, STOP_LABELS } from '../lib/rope.ts';
import { Ring, Rope } from './Rope.tsx';

/** The Mac app's menu bar popover (HoldfastMac/Sources/Holdfast/PopoverView.swift, 0.3.0), same sizes and words. */
export const MAC_WIDTH = 336;
export const MAC_SLACK = 14;

const ROPE = 10;
const LINE_HEIGHT = 62;
const START = 22;
const END = 32;

const lineX = (fraction: number) => START + (MAC_WIDTH - START - END) * fraction;
const lineY = (x: number, sag: number) => {
  const t = x / MAC_WIDTH;
  return 30 + sag * 4 * t * (1 - t) - sag / 2;
};
/** Height of the rope at the popover's edges, from the top of the line. */
export const macEdgeY = (sag: number) => lineY(0, sag);

export function MacLine({ fraction, sag, children, ref }: { fraction: number; sag: number; children: ReactNode; ref?: Ref<HTMLDivElement> }) {
  const y = (x: number) => lineY(x, sag);
  const ringX = lineX(fraction);
  return (
    <div className="pop-line" ref={ref}>
      <svg width={MAC_WIDTH} height={LINE_HEIGHT} viewBox={`0 0 ${MAC_WIDTH} ${LINE_HEIGHT}`} aria-hidden="true">
        <Rope points={curve(-10, MAC_WIDTH + 10, y)} width={ROPE} color="var(--rope-rest)" />
        <Rope points={curve(-10, ringX, y)} width={ROPE} />
        {STOP_LABELS.map((label, i) => {
          const at = (i + 1) / STOP_LABELS.length;
          const x = lineX(at);
          return (
            <g key={label} transform={`translate(${x} ${y(x)})`}>
              <rect x={-6} y={-10} width={12} height={20} rx={5} fill={at <= fraction + 0.001 ? 'var(--rope-live)' : 'var(--rope-rest)'} stroke="var(--outline)" strokeWidth={2} />
              <path d="M-5 -1L5 -5M-5 5L5 1" stroke="var(--strand)" strokeWidth={1.5} />
            </g>
          );
        })}
        <Ring x={ringX} y={y(ringX)} r={15} />
      </svg>
      <div className="pop-stops" style={{ left: lineX(1 / 12), width: lineX(1) - lineX(0) }}>
        {children}
      </div>
    </div>
  );
}

export function MacFooter() {
  return (
    <div className="pop-footer" aria-hidden="true">
      <span>Settings…</span>
      <span>Quit Holdfast</span>
    </div>
  );
}
