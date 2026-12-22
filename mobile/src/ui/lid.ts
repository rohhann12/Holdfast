import type { Lid } from '../core';

export const LID_SWITCH = 'Keep going with the lid closed';

export const lidIsOn = ({ mode }: Lid) => mode === 'ready' || mode === 'starting' || mode === 'active';

const STOPS: Partial<Record<string, string>> = {
  battery: 'Closed-lid mode stopped because the battery is low.',
  heat: 'Closed-lid mode stopped because the Mac got too hot.',
  slept: 'The Mac slept with the lid closed. Changing the charger or a display can cause that.',
  refused: 'macOS didn’t accept closed-lid mode, so it’s off.',
};

/** Why closed-lid mode ended before it was turned off. */
export function lidWarning(lid?: Lid): string | null {
  if (lid?.mode !== 'stopped') return null;
  return STOPS[lid.stop ?? ''] ?? 'Closed-lid mode stopped.';
}

/** Says the lid can be closed only while the Mac reports that macOS accepted it, and the report is fresh. */
export function lidLine(lid: Lid, stale: boolean): string {
  switch (lid.mode) {
    case 'ready':
      return 'Keep it open until the session has started.';
    case 'starting':
      return 'Keep it open for now. Waiting for macOS.';
    case 'active':
      if (stale) return 'On at the last answer, but not confirmed now.';
      return lid.closed ? 'The lid is closed. Your Mac is still awake.' : 'You can close the lid now.';
  }
  const sleeps = lid.closed ? 'The lid is closed, so your Mac may go to sleep.' : 'Closing the lid puts it to sleep.';
  return [lidWarning(lid), sleeps].filter(Boolean).join(' ');
}

/** What can still put the Mac to sleep. The lid itself has its own line once the Mac has been set up for it. */
export function sleepNote(lid?: Lid): string {
  if (!lid) return 'Closing the lid, choosing Sleep or a low battery still puts it to sleep.';
  if (lid.mode === 'setup') {
    return `Closing the lid puts it to sleep. To change that, turn on “${LID_SWITCH}” in Holdfast on your Mac once.`;
  }
  if (lid.mode === 'active') {
    return 'Choosing Sleep, a low battery, heat, or a charger or display change can still put it to sleep.';
  }
  return 'Choosing Sleep or a low battery still puts it to sleep.';
}
