import { useEffect, useRef, useState } from 'react';

import { prefersReducedMotion } from './useSpring.ts';

const MAX_SECONDS = 480 * 60;

export function countdown(total: number): string {
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

export function spoken(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  const part = (count: number, unit: string) => (count ? `${count} ${unit}${count > 1 ? 's' : ''}` : '');
  return [part(h, 'hour'), part(m, 'minute')].filter(Boolean).join(' ');
}

/** As the Mac app writes it: rounded up, so a running session never reads 0. */
export function short(seconds: number): string {
  const minutes = Math.ceil(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  return minutes % 60 ? `${Math.floor(minutes / 60)}h ${minutes % 60}m` : `${minutes / 60}h`;
}

export const clock = (time: number) => new Date(time).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

/** A pretend session for the page's demo. The phone starts it and adds an hour, unless the visitor gets there first. */
export function useDemoSession() {
  /** How many times the phone has told the Mac something. */
  const [sent, setSent] = useState(0);
  const [screenOn, setScreenOn] = useState(false);
  const [endsAt, setEndsAt] = useState<number | null>(null);
  const [now, setNow] = useState(0);
  const touched = useRef(false);

  const left = endsAt === null ? 0 : Math.max(0, Math.ceil((endsAt - now) / 1000));
  const held = left > 0;

  function start(length: number) {
    setNow(Date.now());
    setEndsAt(Date.now() + length * 60_000);
  }
  const touch = () => {
    touched.current = true;
  };

  useEffect(() => {
    const still = prefersReducedMotion();
    const send = (length: number) => {
      if (touched.current) return;
      start(length);
      setSent((count) => count + 1);
    };
    const timers = [setTimeout(send, still ? 0 : 1200, 60)];
    if (!still) timers.push(setTimeout(send, 3400, 120));
    return () => timers.forEach(clearTimeout);
  }, []);

  useEffect(() => {
    if (!held) return;
    const tick = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(tick);
  }, [held]);

  return {
    held,
    left,
    until: endsAt === null ? '' : clock(endsAt),
    screenOn,
    setScreenOn,
    touch,
    sent,
    signal: () => setSent((count) => count + 1),
    hold(length: number) {
      touch();
      start(length);
    },
    change(minutes: number) {
      touch();
      setEndsAt((end) => Math.min((end ?? Date.now()) + minutes * 60_000, Date.now() + MAX_SECONDS * 1000));
    },
    end() {
      touch();
      setEndsAt(null);
    },
  };
}

export type DemoSession = ReturnType<typeof useDemoSession>;
