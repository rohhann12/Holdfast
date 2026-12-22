import { Pressable, StyleSheet, Text, View } from 'react-native';

import { tapFeedback } from './components';
import { useSpring } from './motion';
import type { Theme } from './theme';

const WIDTH = 60;
const HEIGHT = 34;
const LINE = 2.5;
const KNOB = 21;
const INSET = (HEIGHT - KNOB) / 2 - LINE;
const TRAVEL = WIDTH - HEIGHT;
/** The same cap as the buttons; past it the words take four lines beside the switch. */
const MAX_SCALE = 1.6;

type Props = { label: string; value: boolean; onChange: (value: boolean) => void; theme: Theme; disabled?: boolean; busy?: boolean };

/** A row that turns something on or off, wherever it is tapped. */
export function Toggle({ label, value, onChange, theme, disabled = false, busy = false }: Props) {
  const x = useSpring(value ? TRAVEL : 0, 700, 48);
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value, disabled, busy }}
      disabled={disabled}
      onPress={() => {
        tapFeedback();
        onChange(!value);
      }}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <Text maxFontSizeMultiplier={MAX_SCALE} style={[styles.text, styles.label, { color: theme.text }]}>{label}</Text>
      <Text maxFontSizeMultiplier={MAX_SCALE} style={[styles.text, { color: theme.text }]}>
        {busy ? 'Asking…' : value ? 'On' : 'Off'}
      </Text>
      <View
        style={[
          styles.track,
          { borderColor: theme.outline, backgroundColor: value ? theme.switchOn : 'transparent' },
        ]}
      >
        <View
          style={[
            styles.knob,
            value
              ? { backgroundColor: theme.accent }
              : { backgroundColor: theme.switchKnobOff, borderColor: theme.outline, borderWidth: LINE },
            { transform: [{ translateX: x }] },
          ]}
        />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 54 },
  pressed: { opacity: 0.65 },
  text: { fontSize: 18, fontWeight: '600' },
  label: { flex: 1 },
  track: { width: WIDTH, height: HEIGHT, borderRadius: HEIGHT / 2, borderWidth: LINE },
  knob: { position: 'absolute', top: INSET, left: INSET, width: KNOB, height: KNOB, borderRadius: KNOB / 2 },
});
