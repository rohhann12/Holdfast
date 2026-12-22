import { useColorScheme } from 'react-native';

export const DISPLAY = 'SofiaSansExtraCondensed_800ExtraBold';

const INK = '#10262E';
const OILSKIN = '#FFC21A';

/** The wordmark's rope keeps these colors in light and dark, so it reads against the letters. */
export const WORDMARK_ROPE = { fill: '#FFFFFF', line: INK };

const light = {
  field: '#D5E2E5',
  sheet: '#EDF2F3',
  row: '#FFFFFF',
  text: INK,
  muted: '#3F555D',
  outline: INK,
  accent: OILSKIN,
  onAccent: INK,
  solid: INK,
  onSolid: '#FFFFFF',
  timer: INK,
  ropeLive: OILSKIN,
  ropeRest: '#FFFFFF',
  /** Rope past the point where the Mac's battery should run out, before and after the ring. */
  spentLive: '#C93A2B',
  spentRest: '#F0B4AA',
  strand: INK,
  switchOn: INK,
  switchKnobOff: '#FFFFFF',
  danger: '#A3241B',
};

export type Theme = typeof light;

const lightHeld: Theme = {
  ...light,
  field: OILSKIN,
  muted: '#3B3818',
  ropeLive: '#FFFFFF',
  ropeRest: '#E0A200',
  spentLive: '#B3261A',
  spentRest: '#E27A4F',
  danger: '#7E1710',
};

const lightAdrift: Theme = { ...light, field: '#E3E6E7', ropeLive: '#FFFFFF' };

const dark: Theme = {
  field: '#0C2028',
  sheet: '#0F262F',
  row: '#1A3742',
  text: '#EAF2F4',
  muted: '#A5BAC1',
  outline: '#EAF2F4',
  accent: OILSKIN,
  onAccent: INK,
  solid: '#EAF2F4',
  onSolid: INK,
  timer: '#EAF2F4',
  ropeLive: OILSKIN,
  ropeRest: '#5F7A84',
  spentLive: '#FF7D6B',
  spentRest: '#7C4B48',
  strand: '#0C2028',
  switchOn: '#16404D',
  switchKnobOff: 'transparent',
  danger: '#FF9A8C',
};

const darkHeld: Theme = { ...dark, field: '#16404D', strand: '#0C2028', timer: OILSKIN, switchOn: '#0C2028' };
const darkAdrift: Theme = { ...dark, field: '#141B1E', ropeLive: '#8FA3AA', ropeRest: '#8FA3AA' };

/** `held`: a session is running. `adrift`: there is no current answer from the Mac. */
export type Mood = 'calm' | 'held' | 'adrift';

const THEMES: Record<'light' | 'dark', Record<Mood, Theme>> = {
  light: { calm: light, held: lightHeld, adrift: lightAdrift },
  dark: { calm: dark, held: darkHeld, adrift: darkAdrift },
};

export function useTheme(mood: Mood = 'calm'): Theme {
  return THEMES[useColorScheme() === 'dark' ? 'dark' : 'light'][mood];
}
