/** Small building blocks: every pressable has a testID, every value a Text of its own. */
import { createContext, useContext, useEffect, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type TextStyle } from 'react-native';
import { useTheme } from './theme';

export function Card({ children, testID, title }: { children: ReactNode; testID?: string; title?: string }) {
  const t = useTheme();
  return (
    <View testID={testID} style={[styles.card, { backgroundColor: t.card, borderColor: t.border }]}>
      {title ? <Text style={[styles.cardTitle, { color: t.muted }]}>{title}</Text> : null}
      {children}
    </View>
  );
}

export function Label({ children, testID, style, muted }: { children: ReactNode; testID?: string; style?: StyleProp<TextStyle>; muted?: boolean }) {
  const t = useTheme();
  return (
    <Text testID={testID} style={[{ color: muted ? t.muted : t.text, fontSize: 15 }, style]}>
      {children}
    </Text>
  );
}

export function Button({
  label,
  testID,
  onPress,
  kind = 'primary',
  disabled,
}: {
  label: string;
  testID: string;
  onPress: () => void;
  kind?: 'primary' | 'secondary';
  disabled?: boolean;
}) {
  const t = useTheme();
  const primary = kind === 'primary';
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: primary ? t.accent : 'transparent', borderColor: t.accent, opacity: disabled ? 0.4 : pressed ? 0.7 : 1 },
      ]}
    >
      <Text style={{ color: primary ? t.accentText : t.accent, fontWeight: '600', fontSize: 15 }}>{label}</Text>
    </Pressable>
  );
}

export function Chip({ label, testID, selected, onPress }: { label: string; testID: string; selected: boolean; onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.chip, { borderColor: selected ? t.accent : t.border, backgroundColor: selected ? t.accent : t.card }]}
    >
      <Text style={{ color: selected ? t.accentText : t.text, fontSize: 14 }}>{label}</Text>
    </Pressable>
  );
}

export const Row = ({ children }: { children: ReactNode }) => <View style={styles.row}>{children}</View>;

export type Verdict = 'PASS' | 'FAIL' | 'WAITING';

export function VerdictText({ verdict, testID }: { verdict: Verdict; testID: string }) {
  const t = useTheme();
  const color = verdict === 'PASS' ? t.pass : verdict === 'FAIL' ? t.fail : t.pending;
  return (
    <Text testID={testID} style={{ color, fontWeight: '700', fontSize: 15 }}>
      {verdict}
    </Text>
  );
}

/** Expected next to actual, one key per line. */
export function Compare({ name, want, got, ok }: { name: string; want: string; got: string; ok: boolean }) {
  const t = useTheme();
  return (
    <View style={styles.compare}>
      <Text style={[styles.key, { color: t.muted }]}>{name}</Text>
      <View style={{ flex: 1 }}>
        <Text testID={`exp-${name}`} style={{ color: t.text, fontSize: 14 }}>
          {want}
        </Text>
        <Text testID={`act-${name}`} style={{ color: ok ? t.pass : t.fail, fontSize: 14 }}>
          {got}
        </Text>
      </View>
    </View>
  );
}

/** Sections report their verdict; the screen shows the overall one. */
export const VerdictContext = createContext<(section: string, v: Verdict) => void>(() => {});
export function useReportVerdict(section: string, v: Verdict) {
  const report = useContext(VerdictContext);
  useEffect(() => report(section, v), [report, section, v]);
}

export const styles = StyleSheet.create({
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, padding: 12, gap: 8 },
  cardTitle: { fontSize: 12, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.5 },
  button: { borderWidth: 1, borderRadius: 10, paddingVertical: 10, paddingHorizontal: 14, alignItems: 'center', minHeight: 44, justifyContent: 'center' },
  chip: { borderWidth: 1, borderRadius: 16, paddingVertical: 6, paddingHorizontal: 12, minHeight: 36, justifyContent: 'center' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  compare: { flexDirection: 'row', gap: 8 },
  key: { width: 76, fontSize: 13 },
  mono: { fontFamily: 'Menlo', fontSize: 12 },
});
