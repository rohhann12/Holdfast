import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text } from 'react-native';

import { BUILD } from '../core';
import { DISPLAY, type Theme } from './theme';

export function tapFeedback() {
  if (Platform.OS !== 'web') void Haptics.selectionAsync()?.catch(() => {});
}

type ButtonProps = {
  label: string;
  onPress: () => void;
  theme: Theme;
  /** accent starts something, solid is the main choice on a colored field, plain is a text link. */
  variant?: 'accent' | 'solid' | 'line' | 'plain';
  danger?: boolean;
  disabled?: boolean;
  busy?: boolean;
  accessibilityLabel?: string;
};

export function Button({
  label,
  onPress,
  theme,
  variant = 'line',
  danger,
  disabled,
  busy,
  accessibilityLabel,
}: ButtonProps) {
  const look = {
    accent: { backgroundColor: theme.accent, borderColor: theme.outline, color: theme.onAccent },
    solid: { backgroundColor: theme.solid, borderColor: theme.solid, color: theme.onSolid },
    line: { backgroundColor: 'transparent', borderColor: theme.outline, color: theme.text },
    plain: { backgroundColor: 'transparent', borderColor: 'transparent', color: theme.text },
  }[variant];
  const color = danger ? theme.danger : look.color;
  const inactive = !!(disabled || busy);
  const big = variant === 'accent' || variant === 'solid';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: inactive, busy: !!busy }}
      disabled={inactive}
      onPress={() => {
        tapFeedback();
        onPress();
      }}
      style={({ pressed }) => [
        styles.button,
        big && styles.big,
        { backgroundColor: look.backgroundColor, borderColor: look.borderColor },
        pressed && styles.pressed,
        inactive && !busy && styles.inactive,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={color} />
      ) : (
        <Text
          maxFontSizeMultiplier={1.6}
          style={[big ? styles.bigLabel : styles.label, variant === 'plain' && styles.link, { color }]}
        >
          {label}
        </Text>
      )}
    </Pressable>
  );
}

/** Development builds only: which code is running, and which relays it accepts. */
export function BuildLabel({ theme }: { theme: Theme }) {
  if (!__DEV__) return null;
  return (
    <Text maxFontSizeMultiplier={1.4} style={[styles.build, { color: theme.muted }]}>
      Preview build {BUILD}
    </Text>
  );
}

type IconButtonProps = {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  theme: Theme;
  busy?: boolean;
  disabled?: boolean;
};

export function IconButton({ icon, label, onPress, theme, busy, disabled }: IconButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled, busy: !!busy }}
      disabled={disabled}
      hitSlop={6}
      onPress={() => {
        tapFeedback();
        onPress();
      }}
      style={({ pressed }) => [styles.icon, pressed && styles.pressed]}
    >
      {busy ? (
        <ActivityIndicator color={theme.text} />
      ) : (
        <Ionicons name={icon} size={24} color={theme.text} />
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 54,
    borderRadius: 16,
    borderWidth: 2.5,
    paddingHorizontal: 14,
    paddingVertical: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  big: { minHeight: 68, borderRadius: 20 },
  label: { fontSize: 18, fontWeight: '700', textAlign: 'center' },
  bigLabel: { fontFamily: DISPLAY, fontSize: 30, lineHeight: 34, textAlign: 'center' },
  link: { fontWeight: '600', textDecorationLine: 'underline' },
  build: { fontSize: 13, textAlign: 'center' },
  icon: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.65 },
  inactive: { opacity: 0.4 },
});
