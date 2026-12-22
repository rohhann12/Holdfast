import { Ionicons } from '@expo/vector-icons';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

import type { Connection, createDemoClient, DemoLid, DemoPower, Pairing } from '../core';
import { BuildLabel, Button, IconButton } from './components';
import { PairingFlow, type PairingFlowProps } from './PairingFlow';
import { DISPLAY, type Theme, useTheme } from './theme';

export type DemoTestState = NonNullable<Parameters<typeof createDemoClient>[0]>['testState'];
export type SheetPage = 'macs' | 'pair';

const DEMO_STATES: { label: string; value: DemoTestState }[] = [
  { label: 'Working', value: undefined },
  { label: 'Mac offline', value: 'offline' },
  { label: 'Mac stops answering during a session', value: 'stops' },
  { label: 'Remote control locked', value: 'remote_locked' },
  { label: 'Phone removed', value: 'revoked' },
];

const DEMO_POWER: { label: string; value: DemoPower }[] = [
  { label: 'Plugged in', value: 'ac' },
  { label: 'On battery', value: 'battery' },
  { label: 'On battery, no estimate yet', value: 'battery_no_estimate' },
];

const DEMO_LID: { label: string; value: DemoLid }[] = [
  { label: 'Lid open', value: 'open' },
  { label: 'Lid closed', value: 'closed' },
  { label: 'Closed-lid mode never turned on', value: 'not_set_up' },
  { label: 'Closed-lid mode stopped by a low battery', value: 'stopped' },
];

type RowProps = { label: string; selected: boolean; onPress: () => void; theme: Theme };

function Row({ label, selected, onPress, theme }: RowProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <Text style={[styles.rowLabel, { color: theme.text }]}>{label}</Text>
      {selected && <Ionicons name="checkmark" size={24} color={theme.text} />}
    </Pressable>
  );
}

type Props = {
  /** Null hides the sheet. */
  page: SheetPage | null;
  onPage: (page: SheetPage | null) => void;
  connection: Connection | null;
  pairings: Pairing[];
  canPair: boolean;
  testState: DemoTestState;
  onTestState: (state: DemoTestState) => void;
  power: DemoPower;
  onPower: (power: DemoPower) => void;
  lid: DemoLid;
  onLid: (lid: DemoLid) => void;
  onSelect: (connection: Connection) => void;
  onLeaveDemo: () => void;
  onPair: PairingFlowProps['onPair'];
  onForget: (pairing: Pairing) => void;
};

export function MacsSheet({
  page,
  onPage,
  connection,
  pairings,
  canPair,
  testState,
  onTestState,
  power,
  onPower,
  lid,
  onLid,
  onSelect,
  onLeaveDemo,
  onPair,
  onForget,
}: Props) {
  const theme = useTheme();
  const window = useWindowDimensions();
  const width = Math.min(window.width, 520);
  const demo = connection?.kind === 'demo';
  const close = () => onPage(null);
  const group = [styles.group, { backgroundColor: theme.row }];

  return (
    <Modal visible={page !== null} animationType="slide" presentationStyle="pageSheet" onRequestClose={close}>
      <SafeAreaProvider>
        <SafeAreaView style={[styles.screen, { backgroundColor: theme.sheet }]}>
          <View style={[styles.bar, { width }]}>
            <Text accessibilityRole="header" style={[styles.barTitle, { color: theme.text }]}>
              {page === 'pair' ? 'Pair a Mac' : 'Macs'}
            </Text>
            <IconButton icon="close" label="Close" theme={theme} onPress={close} />
          </View>
          <ScrollView
            automaticallyAdjustKeyboardInsets
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={[styles.content, { width }]}
          >
            {page === 'pair' ? (
              <PairingFlow available={canPair} width={width} theme={theme} onPair={onPair} />
            ) : (
              <View style={styles.list}>
                {pairings.map((pairing) => (
                  <View key={pairing.id} style={[group, styles.mac]}>
                    <Row
                      label={pairing.name}
                      selected={connection?.kind === 'paired' && connection.pairing.id === pairing.id}
                      theme={theme}
                      onPress={() => {
                        onSelect({ kind: 'paired', pairing });
                        close();
                      }}
                    />
                    <IconButton
                      icon="trash-outline"
                      label={`Forget ${pairing.name}`}
                      theme={theme}
                      onPress={() => onForget(pairing)}
                    />
                  </View>
                ))}
                <Button label="Pair a Mac" variant="accent" theme={theme} onPress={() => onPage('pair')} />
                {demo ? (
                  <View style={styles.demo}>
                    <Text accessibilityRole="header" maxFontSizeMultiplier={1.3} style={[styles.section, { color: theme.text }]}>
                      Demo states
                    </Text>
                    <Text style={[styles.note, { color: theme.muted }]}>
                      See how the app looks when something is wrong. All simulated.
                    </Text>
                    <View style={group}>
                      {DEMO_STATES.map(({ label, value }) => (
                        <Row
                          key={label}
                          label={label}
                          selected={value === testState}
                          theme={theme}
                          onPress={() => {
                            onTestState(value);
                            close();
                          }}
                        />
                      ))}
                    </View>
                    <Text accessibilityRole="header" maxFontSizeMultiplier={1.3} style={[styles.section, { color: theme.text }]}>
                      Demo power
                    </Text>
                    <Text style={[styles.note, { color: theme.muted }]}>
                      Sessions over 8 hours need a plugged-in Mac. On battery, the rope shows how far the charge should last.
                    </Text>
                    <View style={group}>
                      {DEMO_POWER.map(({ label, value }) => (
                        <Row
                          key={value}
                          label={label}
                          selected={value === power}
                          theme={theme}
                          onPress={() => {
                            onPower(value);
                            close();
                          }}
                        />
                      ))}
                    </View>
                    <Text accessibilityRole="header" maxFontSizeMultiplier={1.3} style={[styles.section, { color: theme.text }]}>
                      Demo lid
                    </Text>
                    <Text style={[styles.note, { color: theme.muted }]}>
                      A closed lid puts the Mac to sleep, unless closed-lid mode is on during a session.
                    </Text>
                    <View style={group}>
                      {DEMO_LID.map(({ label, value }) => (
                        <Row
                          key={value}
                          label={label}
                          selected={value === lid}
                          theme={theme}
                          onPress={() => {
                            onLid(value);
                            close();
                          }}
                        />
                      ))}
                    </View>
                    <Button label="Leave the demo" theme={theme} onPress={onLeaveDemo} />
                  </View>
                ) : (
                  <Button
                    label="Try the demo"
                    theme={theme}
                    onPress={() => {
                      onSelect({ kind: 'demo' });
                      close();
                    }}
                  />
                )}
              </View>
            )}
            <BuildLabel theme={theme} />
          </ScrollView>
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  bar: {
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: 24,
    paddingRight: 14,
    paddingTop: 14,
  },
  barTitle: { fontSize: 18, fontWeight: '700' },
  content: { alignSelf: 'center', paddingTop: 14, paddingBottom: 32, gap: 24 },
  list: { paddingHorizontal: 24, gap: 16 },
  group: { borderRadius: 20, paddingHorizontal: 18, paddingVertical: 6 },
  mac: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingRight: 8 },
  row: { flexGrow: 1, flexShrink: 1, minHeight: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  rowLabel: { fontSize: 18, fontWeight: '600', flexShrink: 1 },
  demo: { gap: 12, paddingTop: 20 },
  section: { fontFamily: DISPLAY, fontSize: 34, lineHeight: 36 },
  note: { fontSize: 16, lineHeight: 22 },
  pressed: { opacity: 0.6 },
});
