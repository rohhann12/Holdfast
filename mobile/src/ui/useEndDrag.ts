import { useEffect, useRef, useState } from 'react';
import type { GestureResponderEvent, ViewProps } from 'react-native';

import type { Controller } from '../core';
import { batteryOf } from './battery';
import { tapFeedback } from './components';
import { fractionOf, knotAt, LONG_STOPS } from './geometry';
import { lineX } from './Rope';
import { dragTo, type Edge, stepFrom } from './sessionEnd';

/** VoiceOver swipes come in bursts; the Mac is asked once they stop. */
const STEP_SETTLE_MS = 1200;
const SIDEWAYS_PX = 6;

export type EndDraft = {
  /** What the session would have left. */
  seconds: number;
  fraction: number;
  /** False when letting go here would change nothing. */
  changes: boolean;
  edge: Edge;
  phase: 'choosing' | 'sending';
  /** The finger is on the rope, so the ring must sit under it. */
  held: boolean;
};

type Finger = { startSeconds: number; moved: number };

type Handlers = Pick<
  ViewProps,
  | 'onStartShouldSetResponder'
  | 'onMoveShouldSetResponder'
  | 'onResponderTerminationRequest'
  | 'onResponderGrant'
  | 'onResponderMove'
  | 'onResponderRelease'
  | 'onResponderTerminate'
  | 'onTouchStart'
>;

/**
 * Choosing a new end for the running session. The choice is held apart from the Mac's answers, so
 * a change on the Mac mid-drag moves neither the ring nor the finger, only the limit it stops at.
 */
export function useEndDrag(controller: Controller, width: number) {
  const { holdSecondsLeft, status, checkedAt, busy, setEnd } = controller;
  const maxSeconds = status?.maxSeconds ?? 0;
  const mark = batteryOf(status, checkedAt)?.mark ?? null;
  const enabled = maxSeconds > 0 && holdSecondsLeft > 0;
  const [finger, setFinger] = useState<Finger | null>(null);
  const [stepped, setStepped] = useState<number | null>(null);
  const [sending, setSending] = useState<number | null>(null);
  const touch = useRef({ x: 0, y: 0, grabbed: 0, pulling: false });
  const length = lineX(width, 1) - lineX(width, 0);

  const result = finger && dragTo({ ...finger, maxSeconds });
  const at = (seconds: number) => fractionOf(seconds / 60, LONG_STOPS);

  const send = async (seconds: number) => {
    setSending(seconds);
    await setEnd(seconds);
    setSending(null);
  };

  const commitSteps = useRef(() => {});
  useEffect(() => {
    commitSteps.current = () => {
      if (stepped === null) return;
      setStepped(null);
      void send(Math.min(stepped, maxSeconds));
    };
  });
  useEffect(() => {
    if (stepped === null) return;
    const timer = setTimeout(() => commitSteps.current(), STEP_SETTLE_MS);
    return () => clearTimeout(timer);
  }, [stepped]);

  const ready = enabled && busy === null && sending === null;

  const pull: Handlers = {
    onStartShouldSetResponder: () => ready,
    onMoveShouldSetResponder: () => ready,
    onTouchStart: ({ nativeEvent }) => {
      touch.current.x = nativeEvent.pageX;
      touch.current.y = nativeEvent.pageY;
    },
    onResponderTerminationRequest: () => false,
    onResponderGrant: ({ nativeEvent }) => {
      touch.current.grabbed = nativeEvent.pageX;
      touch.current.pulling = true;
      tapFeedback();
      setStepped(null);
      setFinger({ startSeconds: holdSecondsLeft, moved: 0 });
    },
    onResponderMove: ({ nativeEvent }: GestureResponderEvent) => {
      if (!finger || !result) return;
      const moved = (nativeEvent.pageX - touch.current.grabbed) / length;
      const next = dragTo({ startSeconds: finger.startSeconds, moved, maxSeconds });
      const crossed = mark !== null && next.fraction > mark !== result.fraction > mark;
      if (crossed || next.edge !== result.edge || knotAt(next.fraction) !== knotAt(result.fraction)) tapFeedback();
      setFinger({ startSeconds: finger.startSeconds, moved });
    },
    onResponderRelease: () => {
      touch.current.pulling = false;
      setFinger(null);
      if (enabled && result?.seconds) void send(result.seconds);
    },
    onResponderTerminate: () => {
      touch.current.pulling = false;
      setFinger(null);
    },
  };

  /**
   * Around the rope, only a sideways pull counts, so the screen still scrolls. It must not ask for a
   * pull the rope already has: React Native calls `onResponderGrant` here even when the rope refuses.
   */
  const pullSideways: Handlers = {
    ...pull,
    onStartShouldSetResponder: () => false,
    onMoveShouldSetResponder: ({ nativeEvent }) => {
      const dx = Math.abs(nativeEvent.pageX - touch.current.x);
      const dy = Math.abs(nativeEvent.pageY - touch.current.y);
      return ready && !touch.current.pulling && dx > SIDEWAYS_PX && dx > dy;
    },
  };

  const step = (direction: 1 | -1) => {
    if (!enabled || busy !== null || sending !== null || finger) return;
    setStepped(stepFrom(stepped ?? holdSecondsLeft, direction, maxSeconds));
  };

  let draft: EndDraft | null = null;
  if (result) {
    draft = {
      ...result,
      seconds: result.seconds ?? holdSecondsLeft,
      changes: result.seconds !== null,
      phase: 'choosing',
      held: true,
    };
  } else if (stepped !== null || sending !== null) {
    const seconds = Math.min((stepped ?? sending)!, maxSeconds || Infinity);
    draft = {
      seconds,
      fraction: at(seconds),
      changes: true,
      edge: null,
      phase: stepped === null ? 'sending' : 'choosing',
      held: false,
    };
  }

  return { enabled, draft, pull, pullSideways, step, change: send };
}
