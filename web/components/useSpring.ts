import { useEffect, useLayoutEffect, useRef, useState } from 'react';

export const useIsomorphicLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

export const prefersReducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The app's spring: low damping makes a slack rope twang as it tightens. */
export function useSpring(target: number, stiffness: number, damping: number): number {
  const [value, setValue] = useState(target);
  const body = useRef({ value: target, velocity: 0 });

  useEffect(() => {
    const state = body.current;
    const reduced = prefersReducedMotion();
    let last = 0;
    let frame = requestAnimationFrame(function step(time) {
      const dt = last ? Math.min(0.032, (time - last) / 1000) : 0.016;
      last = time;
      const near = Math.max(0.0005, Math.abs(target) * 0.002);
      state.velocity += ((target - state.value) * stiffness - state.velocity * damping) * dt;
      state.value += state.velocity * dt;
      if (reduced || (Math.abs(target - state.value) < near && Math.abs(state.velocity) < near * 20)) {
        state.value = target;
        state.velocity = 0;
        setValue(target);
        return;
      }
      setValue(state.value);
      frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [target, stiffness, damping]);

  return value;
}
