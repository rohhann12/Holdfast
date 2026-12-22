import { useEffect, useState } from 'react';
import { AccessibilityInfo, Alert, Platform, StyleSheet, Text, View } from 'react-native';

import { BATTERY_MAX_SECONDS, type Controller, MIN_SECONDS } from '../core';
import { batteryNote, batteryOf, runsOutBefore, runsOutNote } from './battery';
import { Button } from './components';
import { formatClock, formatEnd, spokenDuration } from './format';
import { lidIsOn, lidLine, lidWarning, LID_SWITCH, sleepNote } from './lid';
import { DurationPicker, RemainingLine } from './SessionLines';
import { DISPLAY, type Theme } from './theme';
import { REMOVE_MINUTES, TimeControls } from './TimeControls';
import { Timer } from './Timer';
import { Toggle } from './Toggle';
import { type EndDraft, useEndDrag } from './useEndDrag';

const GUTTER = 24;

type Props = { controller: Controller; width: number; theme: Theme };

function ActionError({ controller, theme }: Omit<Props, 'width'>) {
  if (!controller.error) return null;
  return (
    <Text accessibilityRole="alert" style={[styles.note, styles.error, { color: theme.danger }]}>
      {controller.error.message}
    </Text>
  );
}

/** With the lid closed, losing the session or closed-lid mode puts the Mac to sleep at once. */
function confirmSleep(closed: boolean | undefined, title: string, label: string, act: () => void) {
  // Alerts do not exist in the web preview, which only has the demo.
  if (!closed || Platform.OS === 'web') return act();
  Alert.alert(title, 'The lid is closed, so your Mac will go to sleep. This phone can’t wake it.', [
    { text: 'Cancel', style: 'cancel' },
    { text: label, style: 'destructive', onPress: act },
  ]);
}

function LidSwitch({ controller, theme }: Omit<Props, 'width'>) {
  const lid = controller.status?.lid;
  const warning = lidWarning(lid);
  useEffect(() => {
    if (warning) AccessibilityInfo.announceForAccessibility(warning);
  }, [warning]);
  if (!lid || lid.mode === 'setup') return null;
  return (
    <View>
      <Toggle
        label={LID_SWITCH}
        value={lidIsOn(lid)}
        busy={controller.busy === 'setLid'}
        disabled={controller.busy !== null}
        onChange={(on) =>
          confirmSleep(!on && lid.closed, 'Turn this off?', 'Turn off', () => void controller.setLid(on))
        }
        theme={theme}
      />
      <Text style={[styles.note, lid.mode === 'off' ? { color: theme.muted } : [styles.strong, { color: theme.text }]]}>
        {lidLine(lid, controller.stale)}
      </Text>
    </View>
  );
}

export function IdleView({ controller, width, theme }: Props) {
  const [chosen, setChosen] = useState(60);
  const [keepDisplayOn, setKeepDisplayOn] = useState(false);
  const { busy, status, checkedAt } = controller;
  const maxSeconds = status?.maxSeconds;
  const minutes = maxSeconds ? Math.min(chosen, maxSeconds / 60) : chosen;
  const battery = batteryOf(status, checkedAt);
  const runsOut = runsOutBefore(battery, (checkedAt ?? 0) + minutes * 60000);
  let note = ' ';
  if (battery && runsOut) note = runsOutNote(battery);
  else if (maxSeconds && !isLong(maxSeconds)) note = batteryNote(battery) ?? PLUG_IN;
  else if (minutes * 60 > BATTERY_MAX_SECONDS) note = 'Keep your Mac plugged in. Unplugging cuts this to 8 hours.';

  return (
    <View style={styles.fill}>
      <View style={styles.hero}>
        <View style={styles.words}>
          <Text accessibilityRole="header" maxFontSizeMultiplier={1.3} style={[styles.heading, { color: theme.text }]}>
            Keep it awake for
          </Text>
          <Timer seconds={minutes * 60} width={width - GUTTER * 2} color={theme.timer} label="selected" />
        </View>
        <View style={styles.line}>
          <DurationPicker
            width={width}
            minutes={minutes}
            maxSeconds={maxSeconds}
            battery={battery}
            runsOut={runsOut}
            onChange={setChosen}
            theme={theme}
          />
          {!!maxSeconds && (
            <Text style={[styles.lineNote, { color: runsOut ? theme.text : theme.muted }, runsOut && styles.strong]}>
              {note}
            </Text>
          )}
        </View>
      </View>
      <View style={styles.actions}>
        <Toggle label="Keep the screen on too" value={keepDisplayOn} onChange={setKeepDisplayOn} theme={theme} />
        <LidSwitch controller={controller} theme={theme} />
        <ActionError controller={controller} theme={theme} />
        <Button
          label="Keep awake"
          accessibilityLabel={`Keep awake for ${spokenDuration(minutes * 60)}`}
          variant="accent"
          theme={theme}
          busy={busy === 'hold'}
          disabled={busy !== null}
          onPress={() => void controller.hold(minutes, keepDisplayOn)}
        />
        <Text style={[styles.note, { color: theme.muted }]}>
          {status?.available ? '' : IDLE_DROPS}
          {status?.available || status?.lid?.mode === 'setup' ? sleepNote(status.lid) : ''}
        </Text>
      </View>
    </View>
  );
}

const IDLE_DROPS =
  'An idle Mac can drop offline. To keep reaching it, turn on “Stay available when idle” in Holdfast on the Mac. ';
const PLUG_IN = 'Plug in your Mac for more than 8 hours.';
const longest = (maxSeconds: number) =>
  isLong(maxSeconds) ? '24 hours is the longest session.' : PLUG_IN;
const isLong = (maxSeconds: number) => maxSeconds > BATTERY_MAX_SECONDS;

/** What the Mac did to the session that nobody asked for, or that differs from what was asked. */
function limitNotice({ status, limited }: Controller): string | null {
  if (!status?.held) return null;
  if (status.cutByBattery) {
    return status.power === 'ac'
      ? 'This was cut to 8 hours when your Mac was unplugged. It’s plugged in now, so you can add time.'
      : 'Mac unplugged, so this was cut to 8 hours.';
  }
  if (!limited) return null;
  if (status.power === 'battery') return `Set to 8 hours. ${PLUG_IN}`;
  return `${isLong(status.maxSeconds ?? 0) ? 24 : 8} hours is the longest session.`;
}

function draftNote(draft: EndDraft, secondsLeft: number, maxSeconds: number, warning: string | null): string {
  if (draft.phase === 'sending') return 'Asking your Mac…';
  if (draft.edge === 'max') return warning ? `8 hours is the longest on battery. ${warning}` : longest(maxSeconds);
  if (draft.edge === 'min') return '5 minutes is the shortest. To stop now, use End session.';
  const change = Math.round((draft.seconds - secondsLeft) / 60);
  if (!draft.changes || !change) return 'No change';
  const words = `${spokenDuration(Math.abs(change) * 60)} ${change > 0 ? 'more' : 'less'}`;
  return warning ? `${words}. ${warning}` : words;
}

export function HeldView({ controller, width, theme }: Props) {
  const { busy, status, checkedAt, holdEndsAt, holdSecondsLeft, stale } = controller;
  const maxSeconds = status?.maxSeconds;
  const drag = useEndDrag(controller, width);
  const { draft, enabled } = drag;
  const seconds = draft ? draft.seconds : holdSecondsLeft;
  const endsAt = draft?.changes
    ? (holdEndsAt ?? 0) + (draft.seconds - holdSecondsLeft) * 1000
    : (holdEndsAt ?? 0);
  const battery = batteryOf(status, checkedAt);
  const runsOut = holdSecondsLeft > 0 && runsOutBefore(battery, endsAt);
  const warning = battery && runsOut ? runsOutNote(battery) : null;
  const outlasted = holdSecondsLeft > 0 && runsOutBefore(battery, holdEndsAt ?? 0);
  const notice = limitNotice(controller);
  const waiting = busy !== null || (draft !== null && !draft.held);

  useEffect(() => {
    if (notice) AccessibilityInfo.announceForAccessibility(notice);
  }, [notice]);
  useEffect(() => {
    if (outlasted) AccessibilityInfo.announceForAccessibility('Battery will probably run out before this ends.');
  }, [outlasted]);

  let heading = 'Time’s up';
  if (draft?.changes) heading = `New end: ${formatEnd(endsAt)}`;
  else if (stale) heading = 'No answer from your Mac';
  else if (holdSecondsLeft) heading = `Awake until ${formatEnd(endsAt)}`;

  const canAdd = holdSecondsLeft <= (maxSeconds ?? BATTERY_MAX_SECONDS) - 60;
  const shorter = holdSecondsLeft - REMOVE_MINUTES * 60;

  let note = ' ';
  if (enabled) {
    note = canAdd ? (batteryNote(battery) ?? 'Pull the rope to change when it ends.') : longest(maxSeconds!);
  }
  if (draft) note = draftNote(draft, holdSecondsLeft, maxSeconds ?? 0, warning);
  else if (stale) {
    note = `Last answer at ${formatClock(checkedAt!)}. It was due to stay awake until ${formatEnd(endsAt)}, but that isn’t confirmed.`;
  } else if (notice || warning) note = [notice, warning].filter(Boolean).join(' ');
  const strong = !!(draft || stale || notice || warning);

  return (
    <View style={styles.fill}>
      <View style={[styles.hero, styles.tight]} {...drag.pullSideways}>
        <View style={styles.words}>
          <Text
            accessibilityRole="header"
            maxFontSizeMultiplier={1.3}
            numberOfLines={1}
            adjustsFontSizeToFit
            style={[styles.heading, { color: theme.text }]}
          >
            {heading}
          </Text>
          <Timer
            seconds={seconds}
            sizedFor={holdSecondsLeft}
            width={width - GUTTER * 2}
            color={theme.timer}
            label={draft?.changes ? 'chosen' : stale ? 'left, not confirmed' : 'left'}
            faded={stale && !draft}
          />
        </View>
        <View style={styles.line}>
          <RemainingLine
            width={width}
            seconds={seconds}
            maxSeconds={maxSeconds}
            battery={battery}
            runsOut={runsOut}
            endsAt={endsAt}
            draft={draft}
            drag={drag}
            theme={theme}
          />
          <Text
            style={[
              styles.lineNote,
              { color: strong ? theme.text : theme.muted },
              strong && styles.strong,
            ]}
          >
            {note}
          </Text>
        </View>
      </View>
      <View style={styles.actions}>
        <ActionError controller={controller} theme={theme} />
        <View style={styles.time}>
          <TimeControls
            width={width - GUTTER * 2}
            onAdd={(minutes) => void controller.extend(minutes)}
            canAdd={!waiting && canAdd}
            onRemove={enabled ? () => void drag.change(shorter) : undefined}
            canRemove={!waiting && shorter >= MIN_SECONDS}
            theme={theme}
          />
        </View>
        <LidSwitch controller={controller} theme={theme} />
        <Button
          label="End session"
          variant="solid"
          theme={theme}
          busy={busy === 'release'}
          disabled={waiting}
          onPress={() => confirmSleep(status?.lid?.closed, 'End session?', 'End session', () => void controller.release())}
        />
        <Text style={[styles.note, { color: theme.muted }]}>
          {status?.keepDisplayOn ? 'The screen stays on too. ' : ''}
          {sleepNote(status?.lid)}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flexGrow: 1, justifyContent: 'space-between', gap: 16 },
  hero: { flexGrow: 1, justifyContent: 'center', paddingTop: 16, gap: 36 },
  tight: { gap: 24 },
  words: { paddingHorizontal: GUTTER, gap: 6 },
  line: { gap: 8 },
  lineNote: { paddingHorizontal: GUTTER, fontSize: 16, lineHeight: 21, minHeight: 42 },
  strong: { fontWeight: '600' },
  heading: { fontFamily: DISPLAY, fontSize: 38, lineHeight: 42 },
  actions: { paddingHorizontal: GUTTER, gap: 14, paddingTop: 12 },
  time: { marginBottom: 2 },
  note: { fontSize: 14, lineHeight: 20 },
  error: { fontSize: 16, lineHeight: 22, fontWeight: '600' },
});
