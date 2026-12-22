import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';

import { curve, type Point, strands, toPath } from './geometry';
import { DISPLAY, type Theme } from './theme';

type RopeProps = { points: Point[]; width: number; color: string; theme: Theme; round?: boolean };

export function Rope({ points, width, color, theme, round }: RopeProps) {
  const path = toPath(points);
  const cap = round ? 'round' : 'butt';
  return (
    <G>
      <Path d={path} stroke={theme.outline} strokeWidth={width + 5} strokeLinecap={cap} fill="none" />
      <Path d={path} stroke={color} strokeWidth={width} strokeLinecap={cap} fill="none" />
      <Path d={strands(points, width)} stroke={theme.strand} strokeWidth={width * 0.14} fill="none" />
    </G>
  );
}

const LINE_HEIGHT = 104;
const CENTER = 42;
const ROPE = 13;
const START = 26;
const END = 42;

export const lineX = (width: number, fraction: number) => START + (width - START - END) * fraction;
export const lineFraction = (width: number, x: number) => (x - START) / (width - START - END);

type KnotLineProps = {
  width: number;
  labels: string[];
  /** Index into `labels` to emphasise. */
  active?: number;
  fraction: number;
  sag: number;
  /** Past this the rope is out of reach right now, and drawn faint. */
  limit?: number;
  /** Where the Mac's battery should run out. The rope past it changes color. */
  mark?: number | null;
  /** The ring is being pulled. */
  gripped?: boolean;
  theme: Theme;
};

const FAINT = 0.3;

/** A nearly empty battery on a post, standing where the charge should run out. */
function BatteryMark({ x, y, theme }: { x: number; y: number; theme: Theme }) {
  const top = y - 40;
  return (
    <G>
      <Path d={`M${x} ${top + 12}V${y + 11}`} stroke={theme.outline} strokeWidth={3} strokeLinecap="round" />
      <Rect x={x - 11} y={top} width={20} height={12} rx={3} fill={theme.field} stroke={theme.outline} strokeWidth={2.5} />
      <Rect x={x - 8} y={top + 3} width={5} height={6} fill={theme.spentLive} />
      <Path d={`M${x + 12} ${top + 4}v4`} stroke={theme.outline} strokeWidth={2.5} strokeLinecap="round" />
    </G>
  );
}

/** A rope with one knot per label and a ring that marks the current place on it. */
export function KnotLine({ width, labels, active, fraction, sag, limit = 1, mark = null, gripped, theme }: KnotLineProps) {
  const y = (x: number) => CENTER + sag * 4 * (x / width) * (1 - x / width) - sag / 2;
  const ringX = lineX(width, fraction);
  const reachX = limit < 1 ? lineX(width, limit) : width + 10;
  const all = curve(-10, reachX, y);
  const markX = mark === null ? reachX : Math.min(reachX, lineX(width, mark));
  const live = curve(-10, Math.min(ringX, markX), y);
  const isSpent = (at: number) => mark !== null && at > mark;
  const ring = gripped ? 25 : 21;
  const spacing = lineX(width, 1 / labels.length) - lineX(width, 0);

  return (
    <View style={[styles.line, { width }]}>
      <Svg width={width} height={LINE_HEIGHT}>
        {limit < 1 && (
          <G opacity={FAINT}>
            <Rope points={curve(reachX, width + 10, y)} width={ROPE} color={theme.ropeRest} theme={theme} />
          </G>
        )}
        <Rope points={all} width={ROPE} color={theme.ropeRest} theme={theme} />
        {markX < reachX && (
          <Path d={toPath(curve(markX, reachX, y))} stroke={theme.spentRest} strokeWidth={ROPE} fill="none" />
        )}
        {markX < ringX && (
          <Path d={toPath(curve(markX, ringX, y))} stroke={theme.spentLive} strokeWidth={ROPE} fill="none" />
        )}
        {markX < reachX && (
          <Path
            d={strands(curve(markX, reachX, y), ROPE)}
            stroke={theme.strand}
            strokeWidth={ROPE * 0.14}
            fill="none"
          />
        )}
        <Path d={toPath(live)} stroke={theme.ropeLive} strokeWidth={ROPE} fill="none" />
        <Path d={strands(live, ROPE)} stroke={theme.strand} strokeWidth={ROPE * 0.14} fill="none" />
        {labels.map((label, i) => {
          const at = (i + 1) / labels.length;
          const x = lineX(width, at);
          const top = y(x) - 13;
          return (
            <G key={label} opacity={at > limit + 0.001 ? FAINT : 1}>
              <Rect
                x={x - 8}
                y={top}
                width={16}
                height={26}
                rx={7}
                fill={
                  at <= fraction + 0.001
                    ? isSpent(at) ? theme.spentLive : theme.ropeLive
                    : isSpent(at) ? theme.spentRest : theme.ropeRest
                }
                stroke={theme.outline}
                strokeWidth={2.5}
              />
              <Path
                d={`M${x - 7} ${top + 12}L${x + 7} ${top + 6}M${x - 7} ${top + 20}L${x + 7} ${top + 14}`}
                stroke={theme.strand}
                strokeWidth={2}
              />
            </G>
          );
        })}
        {mark !== null && markX < reachX && <BatteryMark x={markX} y={y(markX)} theme={theme} />}
        <Circle cx={ringX} cy={y(ringX)} r={ring} stroke={theme.outline} strokeWidth={10} fill="none" />
        <Circle cx={ringX} cy={y(ringX)} r={ring} stroke={theme.accent} strokeWidth={5} fill="none" />
      </Svg>
      {labels.map((label, i) => (
        <Text
          key={label}
          maxFontSizeMultiplier={1.3}
          numberOfLines={1}
          style={[
            styles.label,
            {
              width: spacing,
              left: lineX(width, (i + 1) / labels.length) - spacing / 2,
              color: i === active ? theme.text : theme.muted,
              opacity: (i + 1) / labels.length > limit + 0.001 ? 0.45 : i === active ? 1 : 0.85,
            },
          ]}
        >
          {label}
        </Text>
      ))}
    </View>
  );
}

/** The same rope, parted: nothing connects this phone to the Mac right now. */
export function PartedRope({ width, theme }: { width: number; theme: Theme }) {
  const middle = 62;
  const gap = width * 0.13;
  const left = width / 2 - gap;
  const right = width / 2 + gap;
  const droop = (t: number) => middle - 14 + 46 * t * t;
  const fray = (x: number, side: 1 | -1) => {
    const y = droop(1);
    return [-0.9, 0.15, 1.1].map((spread) =>
      curve(0, 1, (t) => y + spread * 13 * t + 9 * t * t, 0.2).map(
        ([t, py]) => [x + side * (2 + 24 * t), py] as const,
      ),
    );
  };
  return (
    <Svg width={width} height={140} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {[...fray(left, 1), ...fray(right, -1)].map((points, i) => (
        <G key={i}>
          <Path d={toPath(points)} stroke={theme.outline} strokeWidth={9} strokeLinecap="round" fill="none" />
          <Path d={toPath(points)} stroke={theme.ropeLive} strokeWidth={4.5} strokeLinecap="round" fill="none" />
        </G>
      ))}
      <Rope points={curve(-10, left, (x) => droop(x / left))} width={18} color={theme.ropeLive} theme={theme} />
      <Rope
        points={curve(right, width + 10, (x) => droop((width - x) / (width - right)))}
        width={18}
        color={theme.ropeLive}
        theme={theme}
      />
      {[left, right].map((x) => (
        <Rect
          key={x}
          x={x - 7}
          y={droop(1) - 14}
          width={14}
          height={28}
          rx={4}
          fill={theme.accent}
          stroke={theme.outline}
          strokeWidth={2.5}
        />
      ))}
    </Svg>
  );
}

const styles = StyleSheet.create({
  line: { height: LINE_HEIGHT },
  label: {
    position: 'absolute',
    top: 78,
    fontFamily: DISPLAY,
    fontSize: 20,
    lineHeight: 24,
    textAlign: 'center',
  },
});
