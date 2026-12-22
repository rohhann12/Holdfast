import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import type { Controller, Lid, LostSession, RelayErrorKind } from '../core';
import { Button } from './components';
import { formatAgo, formatClock, formatLastSeen } from './format';
import { PartedRope } from './Rope';
import { DISPLAY, type Theme } from './theme';

type Message = { title: string; detail: string };

/** Points at a closed lid only where the Mac had said that would put it to sleep. */
function whySilent(lid?: Lid): string {
  if (lid?.mode === 'active') return 'even with the lid closed, but it may be asleep or offline now.';
  if (lid) return 'but it may be asleep now. Closing the lid does that while closed-lid mode is off.';
  return 'but it may be asleep now.';
}

/** A session was running when the answers stopped, so the Mac is not known to be awake any more. */
function explainLost(lost: LostSession, kind?: RelayErrorKind): Message {
  const due = `It was due to stay awake until ${formatClock(lost.endsAt)}`;
  if (kind === 'network' || kind === 'timeout') {
    return {
      title: 'Can’t reach your Mac',
      detail: `${due}, but nothing confirms that now. Check this phone’s connection first.`,
    };
  }
  return {
    title: 'Your Mac stopped answering',
    detail: `${due}, ${whySilent(lost.lid)} This phone can’t wake it. Open it, then check again.`,
  };
}

function explain({ error, lost }: Controller): Message {
  if (lost) return explainLost(lost, error?.kind);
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
  const { error, busy, lost } = controller;
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 10000);
    return () => clearInterval(timer);
  }, []);

  if (!error) {
    return (
      <View style={styles.checking}>
        <ActivityIndicator size="large" color={theme.text} />
        <Text style={[styles.detail, { color: theme.muted }]}>Checking your Mac…</Text>
      </View>
    );
  }

  const { title, detail } = explain(controller);
  const lastSeen = Math.max((error.lastSeen ?? 0) * 1000, lost?.answeredAt ?? 0);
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
        {lastSeen > 0 && (
          <Text style={[styles.detail, styles.lastSeen, { color: theme.text }]}>
            {formatLastSeen(lastSeen, now)}, {formatAgo(lastSeen, Math.max(now, lastSeen))}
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
  lastSeen: { fontWeight: '700' },
  actions: { paddingHorizontal: 24, gap: 10, paddingBottom: 12 },
});
