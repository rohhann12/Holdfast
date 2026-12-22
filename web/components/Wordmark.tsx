import { curve } from '../lib/rope.ts';
import { Rope } from './Rope.tsx';

const CELL = 100;
const SIZE = 232;
const ROW = 181;

function Rows({ rows, className }: { rows: string[]; className: string }) {
  const width = rows[0].length * CELL + 32;
  const under = (row: number, i: number) => (row + i) % 2 === 0;
  const letters = (front: boolean) =>
    rows.flatMap((word, row) =>
      [...word].map((letter, i) =>
        front && under(row, i) ? null : (
          <text key={`${row}-${i}`} x={16 + CELL * (i + 0.5)} y={ROW * (row + 0.5) + SIZE * 0.345} textAnchor="middle">
            {letter}
          </text>
        ),
      ),
    );
  return (
    <svg className={`wordmark ${className}`} viewBox={`0 0 ${width} ${ROW * rows.length}`} aria-hidden="true">
      <g fontSize={SIZE}>{letters(false)}</g>
      {rows.map((word, row) => (
        <Rope
          key={word}
          width={17}
          points={curve(-12, width + 12, (x) => {
            const swing = Math.cos(((x - 16) / CELL - 0.5) * Math.PI) * 13;
            return ROW * (row + 0.5) + (row ? -swing : swing);
          })}
        />
      ))}
      <g fontSize={SIZE}>{letters(true)}</g>
    </svg>
  );
}

/** The app's opening screen: one rope threaded over and under the letters. */
export function Wordmark() {
  return (
    <>
      <Rows rows={['HOLDFAST']} className="wide-only" />
      <Rows rows={['HOLD', 'FAST']} className="narrow-only" />
    </>
  );
}
