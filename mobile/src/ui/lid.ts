import type { Lid } from '../core';

export const LID_SWITCH = 'Keep going with the lid closed';

const SLEEPS = 'Closing the lid, choosing Sleep or a low battery still puts it to sleep.';
const STILL_SLEEPS =
  'Choosing Sleep, a low battery, heat, or changing the charger or a display while it’s closed can still put it to sleep.';

export const lidIsOn = ({ mode }: Lid) => mode === 'ready' || mode === 'starting' || mode === 'active';

/** Says the lid can be closed only while the Mac reports that macOS accepted it, and the report is fresh. */
export function lidNote(lid?: Lid, stale = false): string {
  switch (lid?.mode) {
    case 'setup':
      return `${SLEEPS} To change that for the lid, turn on “${LID_SWITCH}” in Holdfast on your Mac once.`;
    case 'ready':
      return 'Keep the lid open until the session has started and this screen says you can close it.';
    case 'starting':
      return 'Waiting for macOS to accept closed-lid mode. Keep the lid open for now.';
    case 'active':
      if (stale) return 'Closed-lid mode was on at the last answer, but that isn’t confirmed now.';
      return `${lid.closed ? 'The lid is closed and your Mac is still awake.' : 'You can close the lid now.'} ${STILL_SLEEPS}`;
  }
  return lid?.closed ? 'The lid is closed and closed-lid mode is off, so your Mac may go to sleep.' : SLEEPS;
}

const STOPS: Partial<Record<string, string>> = {
  battery: 'Closed-lid mode stopped because the battery is low.',
  heat: 'Closed-lid mode stopped because the Mac got too hot.',
  slept: 'The Mac slept with the lid closed. Changing the charger or a display can cause that.',
  refused: 'macOS didn’t accept closed-lid mode, so it’s off.',
};

/** Why closed-lid mode ended before the session did. */
export function lidWarning(lid?: Lid): string | null {
  if (lid?.mode !== 'stopped') return null;
  return STOPS[lid.stop ?? ''] ?? 'Closed-lid mode stopped.';
}
