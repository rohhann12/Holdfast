import { countdown } from './useDemoSession.ts';

/** Fixed-width figures, sized to fit `width`. */
export function Timer({ seconds, width, max = 178 }: { seconds: number; width: number; max?: number }) {
  const glyphs = [...countdown(seconds)];
  const ems = glyphs.reduce((sum, glyph) => sum + (glyph === ':' ? 0.21 : 0.41), 0);
  const size = Math.min(max, width / ems);
  return (
    <div className="timer" style={{ fontSize: size }} aria-hidden="true">
      {glyphs.map((glyph, i) => (
        <span key={glyphs.length - i} style={{ width: `${glyph === ':' ? 0.21 : 0.41}em` }}>
          {glyph}
        </span>
      ))}
    </div>
  );
}
