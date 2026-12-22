import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

export function useReduceMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    let alive = true;
    void AccessibilityInfo.isReduceMotionEnabled()?.then((value) => alive && setReduced(value));
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => {
      alive = false;
      subscription?.remove();
    };
  }, []);
  return reduced;
}

/**
 * A value that springs from `initial` to `target`. Low damping makes a slack rope twang as it tightens.
 * `follow` drops the spring, for a value that sits under a finger.
 */
export function useSpring(
  target: number,
  stiffness: number,
  damping: number,
  initial = target,
  follow = false,
): number {
  const reduced = useReduceMotion();
  const [value, setValue] = useState(initial);
  const body = useRef({ value: initial, velocity: 0 });

  useEffect(() => {
    const state = body.current;
    let last = 0;
    let frame = requestAnimationFrame(function step(time) {
      const dt = last ? Math.min(0.032, (time - last) / 1000) : 0.016;
      last = time;
      const near = Math.max(0.0005, Math.abs(target) * 0.002);
      state.velocity += ((target - state.value) * stiffness - state.velocity * damping) * dt;
      state.value += state.velocity * dt;
      if (reduced || follow || (Math.abs(target - state.value) < near && Math.abs(state.velocity) < near * 20)) {
        state.value = target;
        state.velocity = 0;
        setValue(target);
        return;
      }
      setValue(state.value);
      frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [target, stiffness, damping, reduced, follow]);

  return value;
}
