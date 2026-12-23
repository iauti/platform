/** The update decision: expected vs actual, the recommended banner and the blocking gate. */
import { PlatformText, useStore, useUpdate } from '@iauti/platform-react-native';
import { createContext, useContext } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { HarnessOps, Session } from '../client';
import { compareUpdate, buckets } from '../scenarios/expected';
import { Button, Card, Compare, Label, VerdictText, styles as kit, useReportVerdict, type Verdict } from './kit';
import { useTheme } from './theme';

export const HarnessContext = createContext<{ session: Session; ops: HarnessOps } | null>(null);
export function useHarness() {
  const h = useContext(HarnessContext);
  if (!h) throw new Error('no harness session');
  return h;
}

/** Links in messages are recorded, not opened: the harness stays in front. */
export function useOpenLink() {
  const { session } = useHarness();
  return (url: string) => session.opened$.set([...session.opened$.get(), url]);
}

const show = (v: unknown) => (v === null || v === undefined ? '—' : String(v));

export function UpdatePanel() {
  const { session } = useHarness();
  const update = useUpdate();
  const expect = session.case.expect;
  const rows = expect.update ? compareUpdate(expect.update, update) : [];
  const title = update.text?.title ?? null;
  const titleOk = expect.title === undefined || expect.title === title;
  const verdict: Verdict = rows.every((r) => r.ok) && titleOk ? 'PASS' : 'FAIL';
  useReportVerdict('update', verdict);
  const opened = useStore(session.opened$);
  const rollout = buckets(session.case);
  return (
    <Card title="Update decision · expected / actual" testID="update-panel">
      {rows.map((r) => (
        <Compare key={r.key} name={r.key} want={show(r.want)} got={show(r.got)} ok={r.ok} />
      ))}
      {expect.title !== undefined ? <Compare name="title" want={show(expect.title)} got={show(title)} ok={titleOk} /> : null}
      <View style={kit.row}>
        <Label muted>Update:</Label>
        <VerdictText testID="verdict-update" verdict={verdict} />
      </View>
      <Label testID="update-state" muted style={{ fontSize: 13 }}>
        {`visible ${update.visible} · dismissed ${update.dismissed} · settled ${update.settled} · blocking ${update.blocking}`}
      </Label>
      {update.promptKey ? (
        <Label testID="update-prompt-key" muted style={[kit.mono]}>
          {`key ${update.promptKey}`}
        </Label>
      ) : null}
      {rollout.map((b) => (
        <Label key={b.id} testID={`bucket-${b.id}`} muted style={{ fontSize: 13 }}>
          {`rollout ${b.id}: bucket ${b.bucket} ${b.inside ? '<' : '≥'} ${Math.round(b.rollout * 100)} → ${b.inside ? 'inside' : 'outside'}`}
        </Label>
      ))}
      {opened.length ? (
        <Label testID="opened-url" muted style={{ fontSize: 13 }}>
          {`opened ${opened[opened.length - 1]}`}
        </Label>
      ) : null}
      {update.outcome === 'recommended' || update.outcome === 'notice' ? <UpdateBanner /> : null}
      {update.visible === false && !update.blocking ? (
        <Label testID="update-no-prompt" muted style={{ fontSize: 13 }}>
          {update.outcome === 'none' ? 'No update prompt.' : update.dismissed ? 'Prompt dismissed ("Later").' : 'Prompt held until the config load settles.'}
        </Label>
      ) : null}
    </Card>
  );
}

/** A recommended update or an update notice: dismissible banner. */
function UpdateBanner() {
  const t = useTheme();
  const update = useUpdate();
  const openLink = useOpenLink();
  if (!update.visible) return null;
  const text = update.text;
  const recommended = update.outcome === 'recommended';
  return (
    <View testID="update-banner" style={[styles.banner, { backgroundColor: t.banner, borderColor: t.accent }]}>
      <Text testID="update-banner-title" style={{ color: t.text, fontWeight: '700', fontSize: 16 }}>
        {text?.title ?? (recommended ? 'Update available' : 'Notice')}
      </Text>
      {text?.body ? (
        <View testID="update-banner-body">
          <PlatformText source={text.body} format={update.format} style={{ color: t.text, fontSize: 15 }} linkStyle={{ color: t.accent }} onLink={openLink} />
        </View>
      ) : null}
      <View style={kit.row}>
        {recommended ? <Button kind="secondary" testID="update-later" label="Later" onPress={() => void update.dismiss()} /> : null}
        <Button testID="update-store" label={text?.action ?? 'Update'} onPress={() => void update.openStore()} />
      </View>
    </View>
  );
}

/** Whether the full-screen gate is up (the header verdict then moves into it). */
export function useGateShown(): boolean {
  const update = useUpdate();
  return update.blocking && update.visible;
}

/** The scenario verdict in the header; hidden while the gate is up, which shows it instead. */
export function HeaderVerdict({ verdict, gated }: { verdict: Verdict; gated: boolean }) {
  const shown = useGateShown();
  return gated && shown ? null : <VerdictText testID="verdict" verdict={verdict} />;
}

/**
 * Required or block: covers the scenario until the user updates. The gate is modal for
 * accessibility (VoiceOver and a real iPhone's XCTest tree skip what it covers), so it carries
 * the scenario verdict itself.
 */
export function UpdateGate({ verdict }: { verdict: Verdict }) {
  const t = useTheme();
  const update = useUpdate();
  const openLink = useOpenLink();
  const { session, ops } = useHarness();
  const opened = useStore(session.opened$);
  const reviews = useStore(session.reviews$);
  const reviewMoment = session.case.expect.review?.moment;
  if (!update.blocking || !update.visible) return null;
  const text = update.text;
  const block = update.outcome === 'block';
  return (
    <View testID="update-gate" accessibilityViewIsModal style={[StyleSheet.absoluteFill, styles.gate, { backgroundColor: t.gate }]}>
      <VerdictText testID="verdict" verdict={verdict} />
      <Text style={{ color: t.muted, fontSize: 13, fontWeight: '600' }}>{block ? 'THIS VERSION IS BLOCKED' : 'UPDATE REQUIRED'}</Text>
      <Text testID="update-gate-title" style={{ color: t.text, fontSize: 24, fontWeight: '700' }}>
        {text?.title ?? (block ? 'This version no longer works' : 'Update required')}
      </Text>
      {text?.body ? (
        <View testID="update-gate-body">
          <PlatformText source={text.body} format={update.format} style={{ color: t.text, fontSize: 16 }} linkStyle={{ color: t.accent }} onLink={openLink} />
        </View>
      ) : null}
      <Text testID="update-gate-outcome" style={{ color: t.muted, fontSize: 13 }}>
        {`${update.outcome} · ${update.reason}${update.ruleId ? ` · ${update.ruleId}` : ''}${update.target ? ` → ${update.target}` : ''}`}
      </Text>
      <Button testID="update-gate-store" label={text?.action ?? 'Update'} onPress={() => void update.openStore()} />
      {reviewMoment ? (
        <>
          <Button
            kind="secondary"
            testID="gate-review-moment"
            label={`Try review moment: ${reviewMoment}`}
            onPress={async () => {
              const r = await ops.review.moment(reviewMoment);
              session.reviews$.set([...session.reviews$.get(), r.reason]);
            }}
          />
          {reviews.length ? <Text testID="gate-review-result" style={{ color: t.muted, fontSize: 13 }}>{`review: ${reviews.join(', ')}`}</Text> : null}
        </>
      ) : null}
      {opened.length ? <Text testID="gate-opened-url" style={{ color: t.muted, fontSize: 13 }}>{`opened ${opened[opened.length - 1]}`}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  banner: { borderWidth: 1, borderRadius: 12, padding: 12, gap: 8 },
  gate: { padding: 24, gap: 16, justifyContent: 'center' },
});
