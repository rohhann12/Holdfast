import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import type { Controller } from '../core';
import { Button } from './components';
import { formatLastSeen } from './format';
import { PartedRope } from './Rope';
import { DISPLAY, type Theme } from './theme';

type Message = { title: string; detail: string };

function explain({ error }: Controller): Message {
  switch (error?.kind) {
    case 'mac_offline':
      return {
        title: 'Your Mac is offline or asleep',
        detail: 'Open it and make sure Holdfast is running, then check again.',
      };
    case 'mac_timeout':
      return {
        title: 'Your Mac is offline or asleep',
        detail: 'It didn’t answer in time. If you just tapped something, it may still have gone through.',
      };
    case 'remote_locked':
      return {
        title: 'Remote control is locked on your Mac',
        detail: 'Unlock it in Holdfast on the Mac, then check again. This phone stays paired.',
      };
    case 'unknown_device':
      return {
        title: 'This phone was removed',
        detail: 'Your Mac no longer accepts it. Pair again to reconnect.',
      };
  }
  return { title: 'Couldn’t check your Mac', detail: error?.message ?? 'There’s no current answer.' };
}

type Props = {
  controller: Controller;
  width: number;
  theme: Theme;
  onPairAgain: () => void;
  onForget: () => void;
};

export function AdriftView({ controller, width, theme, onPairAgain, onForget }: Props) {
  const { error, busy } = controller;

  if (!error) {
    return (
      <View style={styles.checking}>
        <ActivityIndicator size="large" color={theme.text} />
        <Text style={[styles.detail, { color: theme.muted }]}>Checking your Mac…</Text>
      </View>
    );
  }

  const { title, detail } = explain(controller);
  const removed = error.kind === 'unknown_device';

  return (
    <View style={styles.fill}>
      <View style={styles.rope}>
        <PartedRope width={width} theme={theme} />
      </View>
      <View style={styles.message}>
        <Text accessibilityRole="header" maxFontSizeMultiplier={1.3} style={[styles.title, { color: theme.text }]}>
          {title}
        </Text>
        <Text accessibilityRole="alert" style={[styles.detail, { color: theme.muted }]}>
          {detail}
        </Text>
        {!!error.lastSeen && (
          <Text style={[styles.detail, { color: theme.muted }]}>
            {formatLastSeen(error.lastSeen * 1000)}
          </Text>
        )}
      </View>
      <View style={styles.actions}>
        {removed ? (
          <>
            <Button label="Pair again" variant="accent" theme={theme} onPress={onPairAgain} />
            <Button label="Forget this Mac" danger theme={theme} variant="plain" onPress={onForget} />
          </>
        ) : (
          <Button
            label="Check again"
            variant="accent"
            theme={theme}
            busy={busy === 'refresh'}
            disabled={busy !== null}
            onPress={() => void controller.refresh()}
          />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flexGrow: 1, justifyContent: 'space-between' },
  checking: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: 16 },
  rope: { flexGrow: 1, justifyContent: 'center', paddingTop: 16 },
  message: { paddingHorizontal: 24, gap: 12, paddingBottom: 32 },
  title: { fontFamily: DISPLAY, fontSize: 54, lineHeight: 54 },
  detail: { fontSize: 18, lineHeight: 26 },
  actions: { paddingHorizontal: 24, gap: 10, paddingBottom: 12 },
});
