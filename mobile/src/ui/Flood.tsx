import { useEffect, useState } from 'react';
import { Animated, Easing, Platform, StyleSheet, useWindowDimensions } from 'react-native';

import { useReduceMotion } from './motion';

/** Spreads `color` over the whole screen from the button that started it, and drains it again. */
export function Flood({ on, color }: { on: boolean; color: string }) {
  const { width, height } = useWindowDimensions();
  const reduced = useReduceMotion();
  const [scale] = useState(() => new Animated.Value(on ? 1 : 0));
  const size = Math.hypot(width, height) * 2;

  useEffect(() => {
    Animated.timing(scale, {
      toValue: on ? 1 : 0,
      duration: reduced ? 0 : on ? 520 : 320,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: Platform.OS !== 'web',
    }).start();
  }, [on, reduced, scale]);

  return (
    <Animated.View
      style={[
        styles.flood,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          left: width / 2 - size / 2,
          top: height - 150 - size / 2,
          backgroundColor: color,
          transform: [{ scale }],
        },
      ]}
    />
  );
}

const styles = StyleSheet.create({ flood: { position: 'absolute', pointerEvents: 'none' } });
