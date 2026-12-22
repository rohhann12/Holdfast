import { curve } from '../lib/rope.ts';
import { Ring, Rope } from './Rope.tsx';

export function Mark() {
  return (
    <svg className="mark" viewBox="0 0 64 40" aria-hidden="true">
      <Rope points={curve(-4, 68, () => 20)} width={9} color="#fff" />
      <Ring x={32} y={20} r={14} />
      <Rope points={curve(24, 40, () => 20)} width={9} color="#fff" />
    </svg>
  );
}
