import { SofiaSansExtraCondensed_800ExtraBold } from '@expo-google-fonts/sofia-sans-extra-condensed/800ExtraBold';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useState } from 'react';
import { Alert, Platform } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import {
  BUILD,
  type Connection,
  createDemoClient,
  type DemoClient,
  type DemoLid,
  type DemoPower,
  createRelayClient,
  pairDevice,
  type Pairing,
  pairingStore,
  RelayError,
  useHelperController,
} from './src/core';
import {
  type DemoTestState,
  DISPLAY,
  HomeScreen,
  MacsSheet,
  Onboarding,
  type PairingFlowProps,
  type SheetPage,
} from './src/ui';

if (__DEV__) console.log(`[Holdfast] build ${BUILD} running on ${Platform.OS} ${String(Platform.Version)}`);

const DEMO: Connection = { kind: 'demo' };

type MainProps = {
  connection: Connection;
  demoClient: DemoClient;
  power: DemoPower;
  lid: DemoLid;
  onTestState: (state: DemoTestState) => void;
  onPage: (page: SheetPage) => void;
  onForget: (pairing: Pairing) => void;
};

function Main({ connection, demoClient, power, lid, onTestState, onPage, onForget }: MainProps) {
  const client = useMemo(
    () =>
      connection.kind === 'demo'
        ? demoClient
        : createRelayClient(connection.pairing),
    [connection, demoClient],
  );
  const controller = useHelperController(client);
  const { refresh } = controller;

  useEffect(() => {
    void refresh();
  }, [power, lid, refresh]);

  return (
    <HomeScreen
      controller={controller}
      name={connection.kind === 'demo' ? 'Demo Mac' : connection.pairing.name}
      demo={connection.kind === 'demo'}
      onOpenMacs={() => onPage('macs')}
      onPairAgain={() => onPage('pair')}
      onForget={() =>
        connection.kind === 'demo' ? onTestState(undefined) : onForget(connection.pairing)
      }
    />
  );
}

export default function App() {
  /** Null shows onboarding. */
  const [connection, setConnection] = useState<Connection | null>(null);
  const [pairings, setPairings] = useState<Pairing[]>([]);
  const [testState, setTestState] = useState<DemoTestState>(undefined);
  const demoClient = useMemo(() => createDemoClient({ testState, lid: 'open' }), [testState]);
  const [power, setPower] = useState<DemoPower>('ac');
  const [lid, setLid] = useState<DemoLid>('open');
  const [page, setPage] = useState<SheetPage | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [fontsLoaded, fontError] = useFonts({ [DISPLAY]: SofiaSansExtraCondensed_800ExtraBold });

  useEffect(() => {
    pairingStore
      .list()
      .then(
        (saved) => {
          setPairings(saved);
          if (saved[0]) {
            setConnection((current) => current ?? { kind: 'paired', pairing: saved[0] });
          }
        },
        () => setPairings([]),
      )
      .finally(() => setLoaded(true));
  }, []);

  function changeTestState(state: DemoTestState) {
    // A new state is a new simulated Mac, which starts plugged in with its lid open.
    if (state !== testState) {
      setPower('ac');
      setLid('open');
    }
    setTestState(state);
  }

  function changePower(next: DemoPower) {
    demoClient.setPower(next);
    setPower(next);
  }

  function changeLid(next: DemoLid) {
    demoClient.moveLid(next);
    setLid(next);
  }

  const pair: PairingFlowProps['onPair'] = async (qr, code, { signal, onApprovalPending }) => {
    let pairing: Pairing;
    try {
      pairing = await pairDevice({
        qr,
        code,
        deviceName: Platform.OS === 'ios' ? 'iPhone' : 'Phone',
        signal,
        onApprovalPending,
      });
    } catch (error) {
      if (error instanceof RelayError && error.attemptsLeft !== undefined) {
        throw new Error(`${error.message} Attempts left: ${error.attemptsLeft}.`);
      }
      throw error;
    }
    if (signal.aborted) return;
    await pairingStore.save(pairing);
    setPairings(await pairingStore.list());
    setConnection({ kind: 'paired', pairing });
    setPage(null);
  };

  function leaveDemo() {
    changeTestState(undefined);
    setPage(null);
    setConnection(pairings[0] ? { kind: 'paired', pairing: pairings[0] } : null);
  }

  async function remove(pairing: Pairing) {
    // Best effort: the phone forgets the Mac even when the Mac cannot be told.
    await createRelayClient(pairing)
      .unpair()
      .catch(() => {});
    await pairingStore.remove(pairing.id);
    const saved = await pairingStore.list();
    setPairings(saved);
    setPage(null);
    setConnection((current) =>
      current?.kind === 'paired' && current.pairing.id === pairing.id
        ? saved[0]
          ? { kind: 'paired', pairing: saved[0] }
          : null
        : current,
    );
  }

  function confirmForget(pairing: Pairing) {
    Alert.alert(
      `Forget ${pairing.name}?`,
      'If your Mac is offline, also remove this phone in Holdfast on the Mac.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Forget', style: 'destructive', onPress: () => void remove(pairing) },
      ],
    );
  }

  if (!loaded || !(fontsLoaded || fontError)) return null;

  return (
    <SafeAreaProvider>
      {connection ? (
        <Main
          connection={connection}
          demoClient={demoClient}
          power={power}
          lid={lid}
          onTestState={changeTestState}
          onPage={setPage}
          onForget={confirmForget}
        />
      ) : (
        <Onboarding onPair={() => setPage('pair')} onDemo={() => setConnection(DEMO)} />
      )}
      <MacsSheet
        page={page}
        onPage={setPage}
        connection={connection}
        pairings={pairings}
        canPair={pairingStore.available}
        testState={testState}
        onTestState={changeTestState}
        power={power}
        onPower={changePower}
        lid={lid}
        onLid={changeLid}
        onSelect={setConnection}
        onLeaveDemo={leaveDemo}
        onPair={pair}
        onForget={confirmForget}
      />
      <StatusBar style="auto" />
    </SafeAreaProvider>
  );
}
