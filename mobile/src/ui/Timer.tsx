import { StyleSheet, Text, View } from 'react-native';

import { formatCountdown, spokenDuration } from './format';
import { DISPLAY } from './theme';

const DIGIT = 0.41;
const COLON = 0.21;
const MAX_SIZE = 178;

type Props = {
  seconds: number;
  width: number;
  color: string;
  label: string;
  /** The time is a guess: nothing has confirmed it lately. */
  faded?: boolean;
  /** Keep the size this time would have, so nothing below moves while `seconds` is being chosen. */
  sizedFor?: number;
};

const isColon = (glyph: string) => glyph === ':';
const sizeOf = (text: string, width: number) =>
  Math.min(MAX_SIZE, width / [...text].reduce((sum, glyph) => sum + (isColon(glyph) ? COLON : DIGIT), 0));

/** Fixed-width cells keep the figures still while they count. */
export function Timer({ seconds, width, color, label, faded, sizedFor = seconds }: Props) {
  const text = formatCountdown(seconds);
  const glyphs = [...text];
  const frame = sizeOf(formatCountdown(sizedFor), width);
  const size = Math.min(frame, sizeOf(text, width));
  return (
    <View
      accessible
      accessibilityRole="timer"
      accessibilityLabel={`${spokenDuration(seconds)} ${label}`}
      style={[styles.row, { height: frame * 0.86, opacity: faded ? 0.3 : 1 }]}
    >
      {glyphs.map((glyph, i) => (
        <Text
          key={glyphs.length - i}
          allowFontScaling={false}
          style={[
            styles.glyph,
            {
              width: size * (isColon(glyph) ? COLON : DIGIT),
              fontSize: size,
              lineHeight: size,
              color,
            },
          ]}
        >
          {glyph}
        </Text>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  glyph: { fontFamily: DISPLAY, textAlign: 'center' },
});
