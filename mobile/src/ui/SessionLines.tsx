import { type GestureResponderEvent, View } from 'react-native';

import type { Battery } from './battery';
import { tapFeedback } from './components';
import { formatEnd, spokenDuration } from './format';
import { useSpring } from './motion';
import { fractionOf, LONG_STOPS, nearestStop, STOPS } from './geometry';
import { KnotLine, lineFraction } from './Rope';
import type { Theme } from './theme';
import type { EndDraft, useEndDrag } from './useEndDrag';

const LABELS = ['15m', '30m', '1h', '2h', '4h', '8h', '12h', '24h'];
const SLACK = 24;

const RUNS_OUT = ', battery will probably run out first';

function useMark(battery: Battery | null) {
  const mark = battery?.mark ?? null;
  const at = useSpring(mark ?? 1, 120, 22);
  return mark === null ? null : at;
}

/** Macs that do not report a limit get the shorter line and its eight hours. */
const lineFor = (maxSeconds?: number) => {
  const stops = maxSeconds ? LONG_STOPS : STOPS;
  return {
    stops,
    labels: LABELS.slice(0, stops.length),
    limit: maxSeconds ? fractionOf(maxSeconds / 60, stops) : 1,
  };
};

type PickerProps = {
  width: number;
  minutes: number;
  maxSeconds?: number;
  battery: Battery | null;
  /** The charge should run out before the chosen time does. */
  runsOut: boolean;
  onChange: (minutes: number) => void;
  theme: Theme;
};

/** Tap or drag along the slack rope to choose how long. */
export function DurationPicker({ width, minutes, maxSeconds, battery, runsOut, onChange, theme }: PickerProps) {
  const { stops, labels, limit } = lineFor(maxSeconds);
  const fraction = useSpring(fractionOf(minutes, stops), 420, 34);
  const mark = useMark(battery);
  const index = stops.indexOf(minutes);

  const choose = (next: number) => {
    const allowed = maxSeconds ? Math.min(next, maxSeconds / 60) : next;
    if (allowed === minutes) return;
    tapFeedback();
    onChange(allowed);
  };
  const follow = (event: GestureResponderEvent) =>
    choose(nearestStop(lineFraction(width, event.nativeEvent.locationX), stops));

  return (
    <View
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel="Session length"
      accessibilityValue={{ text: spokenDuration(minutes * 60) + (runsOut ? RUNS_OUT : '') }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={({ nativeEvent }) => {
        const step = nativeEvent.actionName === 'increment' ? 1 : -1;
        choose(stops[Math.min(stops.length - 1, Math.max(0, index + step))]);
      }}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderTerminationRequest={() => false}
      onResponderGrant={follow}
      onResponderMove={follow}
    >
      <View style={{ pointerEvents: 'none' }}>
        <KnotLine
          width={width}
          labels={labels}
          active={index}
          fraction={fraction}
          sag={SLACK}
          limit={limit}
          mark={mark}
          theme={theme}
        />
      </View>
    </View>
  );
}

type RemainingProps = {
  width: number;
  seconds: number;
  maxSeconds?: number;
  battery: Battery | null;
  runsOut: boolean;
  endsAt: number;
  draft: EndDraft | null;
  drag: Pick<ReturnType<typeof useEndDrag>, 'enabled' | 'pull' | 'step'>;
  theme: Theme;
};

/** The same rope pulled tight; the ring runs down it as the session runs out, and can be pulled to a new end. */
export function RemainingLine({ width, seconds, maxSeconds, battery, runsOut, endsAt, draft, drag, theme }: RemainingProps) {
  const { stops, labels, limit } = lineFor(maxSeconds);
  const target = draft ? draft.fraction : fractionOf(seconds / 60, stops);
  const fraction = useSpring(target, 160, 20, target, draft?.held);
  const sag = useSpring(0, 520, 13, SLACK);
  const mark = useMark(battery);
  const line = (
    <KnotLine
      width={width}
      labels={labels}
      fraction={fraction}
      sag={sag}
      limit={limit}
      mark={mark}
      gripped={draft?.held}
      theme={theme}
    />
  );
  if (!drag.enabled) {
    return (
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {line}
      </View>
    );
  }
  return (
    <View
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel="Session end"
      accessibilityHint="Swipe up for more time, down for less"
      accessibilityValue={{ text: `${formatEnd(endsAt)}, ${spokenDuration(seconds)} left${runsOut ? RUNS_OUT : ''}` }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={({ nativeEvent }) => drag.step(nativeEvent.actionName === 'increment' ? 1 : -1)}
      {...drag.pull}
    >
      <View style={{ pointerEvents: 'none' }}>{line}</View>
    </View>
  );
}
