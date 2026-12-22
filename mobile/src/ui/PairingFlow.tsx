import { CameraView, useCameraPermissions } from 'expo-camera';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, StyleSheet, Text, TextInput, View, type ViewStyle } from 'react-native';

import { parsePairingQr, type PairingQr } from '../core';
import { Button } from './components';
import { useSpring } from './motion';
import { KnotLine } from './Rope';
import { DISPLAY, type Theme } from './theme';

export type PairingFlowProps = {
  /** False where there is no secure storage; nothing can be paired then. */
  available: boolean;
  width: number;
  theme: Theme;
  /** Resolves once the Mac has allowed this phone; rejects with a message to show. */
  onPair: (
    qr: PairingQr,
    code: string,
    options: { signal: AbortSignal; onApprovalPending: () => void },
  ) => Promise<void>;
};

const STEPS = ['Scan', 'Code', 'Allow'];
const DIGITS = 4;
const CORNERS: ViewStyle[] = [
  { top: 0, left: 0, borderTopWidth: 6, borderLeftWidth: 6, borderTopLeftRadius: 18 },
  { top: 0, right: 0, borderTopWidth: 6, borderRightWidth: 6, borderTopRightRadius: 18 },
  { bottom: 0, left: 0, borderBottomWidth: 6, borderLeftWidth: 6, borderBottomLeftRadius: 18 },
  { bottom: 0, right: 0, borderBottomWidth: 6, borderRightWidth: 6, borderBottomRightRadius: 18 },
];

function Scanner({ onText, theme }: { onText: (text: string) => void; theme: Theme }) {
  const [permission, requestPermission] = useCameraPermissions();
  const [failed, setFailed] = useState(false);
  const frame = [styles.frame, { borderColor: theme.outline, backgroundColor: theme.row }];

  if (permission?.granted && !failed) {
    return (
      <View style={[styles.frame, styles.finder]}>
        <CameraView
          accessibilityLabel="QR code scanner"
          style={StyleSheet.absoluteFill}
          facing="back"
          barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
          onBarcodeScanned={({ data }) => onText(data)}
          onMountError={() => setFailed(true)}
        />
        <View style={styles.corners}>
          {CORNERS.map((corner, i) => (
            <View key={i} style={[styles.corner, corner, { borderColor: theme.accent }]} />
          ))}
        </View>
      </View>
    );
  }

  const blocked = permission && !permission.granted && !permission.canAskAgain;
  return (
    <View style={[frame, styles.ask]}>
      {!permission ? (
        <ActivityIndicator color={theme.text} accessibilityLabel="Checking camera access" />
      ) : (
        <>
          <Text style={[styles.body, styles.centered, { color: theme.muted }]}>
            {failed
              ? 'The camera couldn’t start. Paste the code text below instead.'
              : blocked
                ? 'Camera access is off for Holdfast.'
                : 'The camera is only used to read this code.'}
          </Text>
          {!failed && (
            <Button
              label={blocked ? 'Open Settings' : 'Turn on camera'}
              variant="accent"
              theme={theme}
              onPress={() => void (blocked ? Linking.openSettings() : requestPermission())}
            />
          )}
        </>
      )}
    </View>
  );
}

function CodeEntry({ code, onChange, theme }: { code: string; onChange: (code: string) => void; theme: Theme }) {
  return (
    <View>
      <View style={styles.cells} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {Array.from({ length: DIGITS }, (_, i) => (
          <View
            key={i}
            style={[
              styles.cell,
              { backgroundColor: i === code.length ? theme.accent : theme.row, borderColor: theme.outline },
            ]}
          >
            <Text allowFontScaling={false} style={[styles.digit, { color: theme.text }]}>
              {code[i] ?? ''}
            </Text>
          </View>
        ))}
      </View>
      <TextInput
        accessibilityLabel="Pairing code"
        accessibilityHint="4 digits. Pairing starts after the last one."
        autoFocus
        caretHidden
        value={code}
        onChangeText={(text) => onChange(text.replace(/\D/g, '').slice(0, DIGITS))}
        keyboardType="number-pad"
        style={styles.hiddenInput}
      />
    </View>
  );
}

export function PairingFlow({ available, width, theme, onPair }: PairingFlowProps) {
  const [pasting, setPasting] = useState(false);
  const [pasted, setPasted] = useState('');
  const [scanned, setScanned] = useState<PairingQr | null>(null);
  const [code, setCode] = useState('');
  const [problem, setProblem] = useState('');
  const [waiting, setWaiting] = useState<'contacting' | 'approval' | null>(null);
  const attempt = useRef<AbortController | null>(null);
  const step = waiting ? 2 : scanned ? 1 : 0;
  const fraction = useSpring((step + 1) / STEPS.length, 180, 20);
  const sag = useSpring(waiting ? 0 : 22, 420, 14);

  useEffect(() => () => attempt.current?.abort(), []);

  if (!available) {
    return (
      <View style={[styles.stack, styles.padded]}>
        <Text accessibilityRole="header" maxFontSizeMultiplier={1.3} style={[styles.title, { color: theme.text }]}>
          Pair on your iPhone
        </Text>
        <Text style={[styles.body, { color: theme.muted }]}>
          Pairing keeps a key in the iPhone’s secure storage, so this preview only has the demo.
        </Text>
      </View>
    );
  }

  function accept(text: string) {
    const result = parsePairingQr(text.trim());
    if (!result.ok) {
      setProblem(result.reason);
      return;
    }
    setScanned(result.qr);
    setPasting(false);
    setPasted('');
    setProblem('');
  }

  function reset() {
    attempt.current?.abort();
    attempt.current = null;
    setScanned(null);
    setCode('');
    setWaiting(null);
    setProblem('');
  }

  async function pair(qr: PairingQr, digits: string) {
    const controller = new AbortController();
    attempt.current = controller;
    setProblem('');
    setWaiting('contacting');
    try {
      await onPair(qr, digits, {
        signal: controller.signal,
        onApprovalPending: () => {
          if (!controller.signal.aborted) setWaiting('approval');
        },
      });
      if (!controller.signal.aborted) reset();
    } catch (error) {
      if (controller.signal.aborted) return;
      setProblem(error instanceof Error ? error.message : 'Pairing failed.');
      setCode('');
      setWaiting(null);
    }
  }

  const alert = !!problem && (
    <Text accessibilityRole="alert" style={[styles.body, styles.problem, { color: theme.danger }]}>
      {problem}
    </Text>
  );

  let title: string;
  let detail: string;
  let content: ReactNode;

  if (waiting) {
    title = waiting === 'approval' ? 'Click Allow on your Mac' : 'Contacting your Mac…';
    detail = `Waiting for ${scanned?.name ?? 'your Mac'}.`;
    content = (
      <>
        <ActivityIndicator size="large" color={theme.text} style={styles.spinner} />
        <Button label="Cancel" theme={theme} onPress={reset} />
      </>
    );
  } else if (scanned) {
    title = 'Type the 4 digits';
    detail = `They’re under the code on ${scanned.name}.`;
    content = (
      <>
        <CodeEntry
          code={code}
          theme={theme}
          onChange={(next) => {
            setCode(next);
            setProblem('');
            if (next.length === DIGITS) void pair(scanned, next);
          }}
        />
        {alert}
        <Button label="Scan again" variant="plain" theme={theme} onPress={reset} />
      </>
    );
  } else {
    title = 'Scan your Mac’s code';
    detail = 'In Holdfast on the Mac, turn on Phone control and choose Pair phone.';
    content = (
      <>
        {!pasting && <Scanner onText={accept} theme={theme} />}
        {pasting && (
          <>
            <TextInput
              accessibilityLabel="Pasted QR text"
              autoFocus
              value={pasted}
              onChangeText={(text) => {
                setPasted(text);
                setProblem('');
              }}
              autoCapitalize="none"
              autoCorrect={false}
              secureTextEntry
              placeholder="Code text"
              placeholderTextColor={theme.muted}
              style={[
                styles.input,
                { color: theme.text, backgroundColor: theme.row, borderColor: theme.outline },
              ]}
            />
            <Button
              label="Use pasted text"
              variant="accent"
              theme={theme}
              disabled={!pasted.trim()}
              onPress={() => accept(pasted)}
            />
          </>
        )}
        {alert}
        <Button
          label={pasting ? 'Use the camera' : 'Paste the code text instead'}
          variant="plain"
          theme={theme}
          onPress={() => {
            setPasting(!pasting);
            setProblem('');
          }}
        />
      </>
    );
  }

  return (
    <View style={styles.stack}>
      <View
        accessible
        accessibilityLabel={`Step ${step + 1} of ${STEPS.length}: ${STEPS[step]}`}
      >
        <KnotLine width={width} labels={STEPS} active={step} fraction={fraction} sag={sag} theme={theme} />
      </View>
      <View style={[styles.stack, styles.padded]}>
        <View accessibilityLiveRegion="polite" style={styles.words}>
          <Text accessibilityRole="header" maxFontSizeMultiplier={1.3} style={[styles.title, { color: theme.text }]}>
            {title}
          </Text>
          <Text style={[styles.body, { color: theme.muted }]}>{detail}</Text>
        </View>
        {content}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 18 },
  padded: { paddingHorizontal: 24 },
  words: { gap: 8 },
  title: { fontFamily: DISPLAY, fontSize: 46, lineHeight: 47 },
  body: { fontSize: 17, lineHeight: 24 },
  centered: { textAlign: 'center' },
  problem: { fontWeight: '600' },
  frame: { aspectRatio: 1, borderRadius: 28, borderWidth: 3, overflow: 'hidden' },
  finder: { borderColor: '#10262E', backgroundColor: '#10262E' },
  corners: { position: 'absolute', top: '18%', bottom: '18%', left: '18%', right: '18%', pointerEvents: 'none' },
  corner: { position: 'absolute', width: 44, height: 44 },
  ask: { justifyContent: 'center', padding: 28, gap: 20 },
  cells: { flexDirection: 'row', gap: 12 },
  cell: { flex: 1, height: 104, borderRadius: 20, borderWidth: 3, alignItems: 'center', justifyContent: 'center' },
  digit: { fontFamily: DISPLAY, fontSize: 72, lineHeight: 78 },
  hiddenInput: { ...StyleSheet.absoluteFill, opacity: 0.02, fontSize: 1 },
  input: { minHeight: 58, borderRadius: 16, borderWidth: 2.5, paddingHorizontal: 16, fontSize: 17 },
  spinner: { marginVertical: 28 },
});
