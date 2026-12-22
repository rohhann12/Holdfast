import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useEffect } from 'react';
import {
  AppState,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { Controller } from '../core';
import { AdriftView } from './AdriftView';
import { IconButton } from './components';
import { Flood } from './Flood';
import { HeldView, IdleView } from './SessionViews';
import { type Mood, type Theme, useTheme } from './theme';

const POLL_MS = 10000;
/** macOS usually takes about a second to accept closed-lid mode. */
const LID_POLL_MS = 2000;

type Props = {
  controller: Controller;
  name: string;
  demo: boolean;
  onOpenMacs: () => void;
  onPairAgain: () => void;
  onForget: () => void;
};

function connectionLine({ status, error, busy, stale }: Controller): string {
  if (stale) return 'Not answering';
  if (status) {
    return `Online${status.lid?.closed ? ', lid closed' : ''}, ${status.held ? 'held awake' : 'free to sleep'}`;
  }
  if (error?.kind === 'mac_offline' || error?.kind === 'mac_timeout') return 'Offline';
  return !error && busy ? 'Checking…' : 'Not connected';
}

export function DemoBanner({ theme }: { theme: Theme }) {
  return (
    <View style={[styles.demo, { backgroundColor: theme.solid }]}>
      <Text maxFontSizeMultiplier={1.4} style={[styles.demoText, { color: theme.onSolid }]}>
        <Text style={styles.demoTag}>DEMO</Text>
        {'  Simulated. Nothing is sent to a Mac.'}
      </Text>
    </View>
  );
}

export function HomeScreen({ controller, name, demo, onOpenMacs, onPairAgain, onForget }: Props) {
  const { width: windowWidth } = useWindowDimensions();
  const width = Math.min(windowWidth, 520);
  const { error, status, busy, holdSecondsLeft, refresh, poll } = controller;
  const held = !!status?.held;
  const mood: Mood = held ? 'held' : status || (!error && busy) ? 'calm' : 'adrift';
  const theme = useTheme(mood);
  const heldTheme = useTheme('held');
  const calmTheme = useTheme(mood === 'adrift' ? 'adrift' : 'calm');
  const ranOut = held && holdSecondsLeft === 0;

  useEffect(() => {
    if (error && Platform.OS !== 'web') {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)?.catch(() => {});
    }
  }, [error]);

  useEffect(() => {
    if (ranOut) void refresh();
  }, [ranOut, refresh]);

  const lidStarting = status?.lid?.mode === 'starting';
  useEffect(() => {
    if (!lidStarting) return;
    const timer = setTimeout(() => void poll(), LID_POLL_MS);
    return () => clearTimeout(timer);
  }, [lidStarting, poll]);

  const removed = error?.kind === 'unknown_device';
  useEffect(() => {
    if (removed) return;
    const timer = setInterval(() => {
      if (AppState.currentState !== 'background') void poll();
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [removed, poll]);

  return (
    <View style={[styles.screen, { backgroundColor: calmTheme.field }]}>
      <Flood on={held} color={heldTheme.field} />
      <SafeAreaView style={styles.screen}>
        {demo && <DemoBanner theme={theme} />}
        <View style={[styles.header, { width }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${name}. ${connectionLine(controller)}`}
            accessibilityHint="Shows your Macs"
            onPress={onOpenMacs}
            style={({ pressed }) => [styles.mac, pressed && styles.pressed]}
          >
            <View style={styles.nameRow}>
              <Text numberOfLines={1} style={[styles.name, { color: theme.text }]}>
                {name}
              </Text>
              <Ionicons name="chevron-down" size={18} color={theme.text} />
            </View>
            <Text style={[styles.connection, { color: theme.muted }]}>
              {connectionLine(controller)}
            </Text>
          </Pressable>
          <IconButton
            icon="refresh"
            label="Refresh"
            theme={theme}
            busy={busy === 'refresh'}
            disabled={busy !== null}
            onPress={() => void refresh()}
          />
        </View>
        <ScrollView
          alwaysBounceVertical={false}
          refreshControl={
            <RefreshControl refreshing={false} tintColor={theme.text} onRefresh={() => void refresh()} />
          }
          contentContainerStyle={[styles.content, { width }]}
        >
          {status ? (
            held ? (
              <HeldView controller={controller} width={width} theme={theme} />
            ) : (
              <IdleView controller={controller} width={width} theme={theme} />
            )
          ) : (
            <AdriftView
              controller={controller}
              width={width}
              theme={theme}
              onPairAgain={onPairAgain}
              onForget={onForget}
            />
          )}
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  demo: { marginHorizontal: 20, marginTop: 4, borderRadius: 10, paddingVertical: 8, paddingHorizontal: 12 },
  demoText: { fontSize: 14, fontWeight: '500', textAlign: 'center' },
  demoTag: { fontWeight: '900' },
  header: {
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: 24,
    paddingRight: 14,
    paddingTop: 10,
  },
  mac: { flexShrink: 1, minHeight: 48, justifyContent: 'center' },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  name: { fontSize: 18, fontWeight: '700', flexShrink: 1 },
  connection: { fontSize: 15 },
  pressed: { opacity: 0.6 },
  content: { flexGrow: 1, alignSelf: 'center', paddingBottom: 12 },
});
