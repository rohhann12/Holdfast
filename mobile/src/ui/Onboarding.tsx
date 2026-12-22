import { ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg from 'react-native-svg';

import { BuildLabel, Button } from './components';
import { curve } from './geometry';
import { Rope } from './Rope';
import { DISPLAY, type Theme, useTheme, WORDMARK_ROPE } from './theme';

const ROWS = ['HOLD', 'FAST'];

/** One rope threaded over and under the letters. */
function Wordmark({ width, theme }: { width: number; theme: Theme }) {
  const cell = (width - 32) / 4;
  const size = cell * 2.32;
  const rowHeight = size * 0.78;
  const under = (row: number, i: number) => (row + i) % 2 === 0;

  const letters = (front: boolean) =>
    ROWS.map((word, row) => (
      <View key={word} style={[styles.word, { top: row * rowHeight, height: rowHeight }]}>
        {[...word].map((letter, i) => (
          <Text
            key={i}
            allowFontScaling={false}
            style={[
              styles.letter,
              {
                width: cell,
                fontSize: size,
                lineHeight: size,
                color: front && !under(row, i) ? 'transparent' : theme.timer,
              },
            ]}
          >
            {letter}
          </Text>
        ))}
      </View>
    ));

  return (
    <View
      accessible
      accessibilityRole="header"
      accessibilityLabel="Holdfast"
      style={{ width, height: rowHeight * 2 }}
    >
      {letters(false)}
      <Svg width={width} height={rowHeight * 2} style={StyleSheet.absoluteFill}>
        {ROWS.map((word, row) => (
          <Rope
            key={word}
            points={curve(
              -12,
              width + 12,
              (x) =>
                rowHeight * (row + 0.5) +
                Math.cos(((x - 16) / cell - 0.5) * Math.PI) * 13 * (row ? -1 : 1),
            )}
            width={17}
            color={WORDMARK_ROPE.fill}
            theme={{ ...theme, outline: WORDMARK_ROPE.line, strand: WORDMARK_ROPE.line }}
          />
        ))}
      </Svg>
      {letters(true)}
    </View>
  );
}

export function Onboarding({ onPair, onDemo }: { onPair: () => void; onDemo: () => void }) {
  const theme = useTheme('held');
  const window = useWindowDimensions();
  const width = Math.min(window.width, 520);
  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.field }]}>
      <ScrollView alwaysBounceVertical={false} contentContainerStyle={[styles.content, { width }]}>
        <View style={styles.mark}>
          <Wordmark width={width} theme={theme} />
        </View>
        <View style={styles.foot}>
          <Text maxFontSizeMultiplier={1.3} style={[styles.lead, { color: theme.text }]}>Keep your Mac awake from your phone.</Text>
          <Text style={[styles.body, { color: theme.muted }]}>
            You’ll need the free Holdfast Mac app too.
          </Text>
          <View style={styles.actions}>
            <Button label="Pair my Mac" variant="solid" theme={theme} onPress={onPair} />
            <Button label="Try the demo" theme={theme} onPress={onDemo} />
          </View>
          <BuildLabel theme={theme} />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { flexGrow: 1, alignSelf: 'center', justifyContent: 'space-between' },
  mark: { flexGrow: 1, justifyContent: 'center', paddingVertical: 24 },
  word: { position: 'absolute', left: 16, right: 16, flexDirection: 'row', alignItems: 'center' },
  letter: { fontFamily: DISPLAY, textAlign: 'center' },
  foot: { paddingHorizontal: 24, paddingBottom: 12, gap: 10 },
  lead: { fontFamily: DISPLAY, fontSize: 40, lineHeight: 42 },
  body: { fontSize: 17, lineHeight: 24 },
  actions: { gap: 12, paddingTop: 18 },
});
