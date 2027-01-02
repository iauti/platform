/** Notices, review moments, the markdown gallery and the locale table. */
import { PlatformText, parseText, pickText, textToPlain, useNotices, useStore, type TextBlock } from '@iauti/platform-react-native';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { markdownCases, textCases } from '../scenarios/conformance';
import { sameList } from '../scenarios/expected';
import type { ReviewResult } from '../scenarios/types';
import { Button, Card, Compare, Label, VerdictText, styles as kit, useReportVerdict, type Verdict } from './kit';
import { useTheme } from './theme';
import { useHarness, useOpenLink } from './update';

export function NoticesPanel() {
  const t = useTheme();
  const { session } = useHarness();
  const { notices, dismiss, getText } = useNotices();
  const openLink = useOpenLink();
  const ids = notices.map((n) => n.id);
  const want = session.case.expect.notices;
  // Dismissing is the user's doing: the expectation is about what the manifest selects at launch.
  const dismissed = useStore(session.dismissed$);
  const ok = !want || sameList(want.filter((id) => !dismissed.includes(id)), ids);
  const verdict: Verdict = ok ? 'PASS' : 'FAIL';
  useReportVerdict('notices', verdict);
  return (
    <Card title="Notices · expected / actual" testID="notices-panel">
      {want ? <Compare name="notices" want={want.join(', ') || '(none)'} got={ids.join(', ') || '(none)'} ok={ok} /> : null}
      <View style={kit.row}>
        <Label muted>Notices:</Label>
        <VerdictText testID="verdict-notices" verdict={verdict} />
      </View>
      {notices.map((n) => {
        const tx = getText(n);
        const sheet = n.style === 'sheet';
        return (
          <View
            key={n.id}
            testID={`notice-${n.id}`}
            style={{
              borderWidth: 1,
              borderColor: t.border,
              backgroundColor: sheet ? t.card : t.banner,
              borderRadius: sheet ? 16 : 10,
              padding: 12,
              gap: 8,
              ...(sheet ? { shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 8, shadowOffset: { width: 0, height: 2 } } : {}),
            }}
          >
            <Text style={{ color: t.muted, fontSize: 12 }}>{`${sheet ? 'SHEET' : 'BANNER'} · ${n.id}${n.dismissible === false ? ' · not dismissible' : ''}`}</Text>
            <Text testID={`notice-${n.id}-title`} style={{ color: t.text, fontSize: 16, fontWeight: '700' }}>
              {tx?.title ?? n.id}
            </Text>
            {tx?.body ? (
              <View testID={`notice-${n.id}-body`}>
                <PlatformText source={tx.body} format={n.format} style={{ color: t.text, fontSize: 15 }} linkStyle={{ color: t.accent }} onLink={openLink} />
              </View>
            ) : null}
            <View style={kit.row}>
              {n.url ? <Button testID={`notice-${n.id}-action`} label={tx?.action ?? 'Open'} onPress={() => openLink(n.url!)} /> : null}
              {n.dismissible !== false ? (
                <Button
                  kind="secondary"
                  testID={`notice-${n.id}-dismiss`}
                  label="Dismiss"
                  onPress={() => {
                    session.dismissed$.set([...session.dismissed$.get(), n.id]);
                    void dismiss(n.id);
                  }}
                />
              ) : null}
            </View>
          </View>
        );
      })}
      {notices.length === 0 ? (
        <Label testID="notices-empty" muted>
          No active notices.
        </Label>
      ) : null}
    </Card>
  );
}

export function ReviewPanel() {
  const t = useTheme();
  const { session, ops } = useHarness();
  const want = session.case.expect.review;
  const shown = useStore(session.review.shown$);
  const got = useStore(session.reviews$) as ReviewResult[];
  const moments = [...new Set([...(want ? [want.moment] : []), ...(session.case.manifest?.review?.moments ?? []).map((m) => m.id)])];
  const verdict: Verdict = !want
    ? 'PASS'
    : got.some((r, i) => r !== want.results[i])
      ? 'FAIL'
      : got.length >= want.results.length
        ? 'PASS'
        : 'WAITING';
  useReportVerdict('review', verdict);
  return (
    <Card title="Review moments · expected / actual" testID="review-panel">
      {want ? (
        <Compare
          name="review"
          want={`${want.moment}: ${want.results.join(' → ')}${want.spec ? ` (§8 evaluator alone: ${want.spec})` : ''}`}
          got={got.length ? got.join(' → ') : '(tap the moment)'}
          ok={verdict !== 'FAIL'}
        />
      ) : null}
      {session.case.history ? (
        <Label muted style={{ fontSize: 13 }} testID="review-history">
          {`history: ${session.case.history.sessions} sessions · first seen ${session.case.history.firstSeenAt} · ${session.case.history.prompts.length} earlier prompt(s)`}
        </Label>
      ) : null}
      <View style={kit.row}>
        <Label muted>Review:</Label>
        <VerdictText testID="verdict-review" verdict={verdict} />
      </View>
      <View style={kit.row}>
        {moments.map((m) => (
          <Button
            key={m}
            testID={`review-moment-${m}`}
            label={`Moment: ${m}`}
            onPress={async () => {
              const r = await ops.review.moment(m);
              session.reviews$.set([...session.reviews$.get(), r.reason]);
            }}
          />
        ))}
      </View>
      <Label testID="review-results">{`results: ${got.join(', ') || '—'}`}</Label>
      <Label testID="review-shown">{`store prompts shown: ${shown}`}</Label>
      {shown > 0 ? (
        <View testID="review-prompt" style={{ borderRadius: 14, padding: 14, backgroundColor: t.banner, gap: 4 }}>
          <Text style={{ color: t.text, fontWeight: '700' }}>Enjoying Platform Harness?</Text>
          <Text style={{ color: t.text, fontSize: 22 }}>★★★★★</Text>
          <Text style={{ color: t.muted, fontSize: 12 }}>Fake StoreKit prompt (expo-store-review shape)</Text>
        </View>
      ) : null}
    </Card>
  );
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export function MarkdownPanel() {
  const t = useTheme();
  const results = markdownCases.map((c) => same(parseText(c.input), c.expect));
  const verdict: Verdict = results.every(Boolean) ? 'PASS' : 'FAIL';
  useReportVerdict('markdown', verdict);
  return (
    <Card title="spec/conformance/markdown.json" testID="markdown-panel">
      <View style={kit.row}>
        <Label muted testID="markdown-count">{`${results.filter(Boolean).length}/${results.length} cases parse as expected`}</Label>
        <VerdictText testID="verdict-markdown" verdict={verdict} />
      </View>
      {markdownCases.map((c, i) => (
        <View key={c.name} testID={`md-${i}`} style={{ borderTopWidth: 1, borderColor: t.border, paddingTop: 8, gap: 6 }}>
          <View style={kit.row}>
            <Text style={{ color: t.muted, fontSize: 13, flexShrink: 1 }}>{`${i + 1}. ${c.name}`}</Text>
            <VerdictText testID={`md-${i}-verdict`} verdict={results[i] ? 'PASS' : 'FAIL'} />
          </View>
          <Text style={[kit.mono, { color: t.muted, backgroundColor: t.code, padding: 6, borderRadius: 6 }]}>{c.input || '(empty)'}</Text>
          <PlatformText source={c.input} format="markdown" style={{ color: t.text, fontSize: 15 }} linkStyle={{ color: t.accent }} onLink={() => {}} />
          <Text testID={`md-${i}-plain`} style={{ color: t.muted, fontSize: 12 }}>
            {`plain: ${JSON.stringify(textToPlain(c.expect as TextBlock[]))}`}
          </Text>
        </View>
      ))}
    </Card>
  );
}

export function LocalePanel() {
  const t = useTheme();
  const rows = textCases.map((c) => ({ c, got: pickText(c.text, c.locale ?? undefined)?.title ?? null }));
  const verdict: Verdict = rows.every((r) => r.got === r.c.expect) ? 'PASS' : 'FAIL';
  useReportVerdict('locale', verdict);
  return (
    <Card title="spec/conformance/text.json · locale fallback" testID="locale-panel">
      <View style={kit.row}>
        <Label muted>Text picks:</Label>
        <VerdictText testID="verdict-locale" verdict={verdict} />
      </View>
      {rows.map(({ c, got }, i) => (
        <Text key={i} testID={`text-${i}`} style={{ color: got === c.expect ? t.text : t.fail, fontSize: 14 }}>
          {`${c.locale ?? '(no locale)'} of [${Object.keys(c.text).join(', ')}] → ${got} (expected ${c.expect})`}
        </Text>
      ))}
    </Card>
  );
}
