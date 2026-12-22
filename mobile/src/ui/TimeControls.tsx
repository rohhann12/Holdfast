import { Pressable, StyleSheet, Text, View } from 'react-native';

import { tapFeedback } from './components';
import { spokenDuration } from './format';
import { DISPLAY, type Theme } from './theme';

export const REMOVE_MINUTES = 15;
const ADD = [15, 30, 60];

const GAP = 12;
const LABEL = 26;
/** Width of "+30m", the widest label, in ems. */
const WIDEST = 1.8;
/** The largest label that still fits the height of the row. */
const MAX_SCALE = 1.4;

type PartProps = {
  minutes: number;
  onPress: () => void;
  disabled: boolean;
  maxScale: number;
  theme: Theme;
};

function Part({ minutes, onPress, disabled, maxScale, theme }: PartProps) {
  const adds = minutes > 0;
  const size = Math.abs(minutes);
  const rest = adds && !disabled ? theme.onAccent : theme.text;
  const down = adds
    ? { fill: theme.onAccent, label: theme.ropeLive }
    : { fill: theme.solid, label: theme.onSolid };
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${adds ? 'Add' : 'Remove'} ${spokenDuration(size * 60)}`}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={() => {
        tapFeedback();
        onPress();
      }}
      style={({ pressed }) => [
        styles.part,
        adds && minutes !== ADD[0] && [styles.divided, { borderColor: rest }],
        pressed && !disabled && { backgroundColor: down.fill },
      ]}
    >
      {({ pressed }) => (
        <Text
          numberOfLines={1}
          maxFontSizeMultiplier={maxScale}
          style={[styles.label, { color: pressed && !disabled ? down.label : rest }]}
        >
          {`${adds ? '+' : '−'}${size < 60 ? `${size}m` : `${size / 60}h`}`}
        </Text>
      )}
    </Pressable>
  );
}

type Props = {
  width: number;
  onAdd: (minutes: number) => void;
  canAdd: boolean;
  /** Left out for Macs that cannot shorten a session. */
  onRemove?: () => void;
  canRemove: boolean;
  theme: Theme;
};

/** Less time on its own, more time as one bar. Every part keeps its size in every state. */
export function TimeControls({ width, onAdd, canAdd, onRemove, canRemove, theme }: Props) {
  const part = onRemove ? (width - GAP) / (ADD.length + 1) : width / ADD.length;
  const maxScale = Math.min(MAX_SCALE, (part - 12) / (LABEL * WIDEST));
  const box = (enabled: boolean) => [
    styles.box,
    { borderColor: theme.outline },
    !enabled && styles.inactive,
  ];
  return (
    <View style={styles.row}>
      {onRemove && (
        <View style={[box(canRemove), { width: part }]}>
          <Part
            minutes={-REMOVE_MINUTES}
            onPress={onRemove}
            disabled={!canRemove}
            maxScale={maxScale}
            theme={theme}
          />
        </View>
      )}
      <View style={[box(canAdd), styles.bar, canAdd && { backgroundColor: theme.ropeLive }]}>
        {ADD.map((minutes) => (
          <Part
            key={minutes}
            minutes={minutes}
            onPress={() => onAdd(minutes)}
            disabled={!canAdd}
            maxScale={maxScale}
            theme={theme}
          />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: GAP, height: 60 },
  box: { flexDirection: 'row', borderWidth: 2.5, borderRadius: 18, overflow: 'hidden' },
  bar: { flex: 1 },
  part: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  divided: { borderLeftWidth: 1.5 },
  label: { fontFamily: DISPLAY, fontSize: LABEL, lineHeight: 31 },
  inactive: { opacity: 0.4 },
});
