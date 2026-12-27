/** The feedback form over the SDK, the fake endpoint's controls, and reply threads. */
import {
  PlatformText,
  useFeedbackConfig,
  usePendingReports,
  useStore,
  useThreads,
  type Attachment,
  type FeedbackKind,
  type FeedbackReport,
  type ThreadMessage,
} from '@iauti/platform-react-native';
import { useState } from 'react';
import { Image, Switch, Text, TextInput, View } from 'react-native';
import { statusOf } from '../scenarios/expected';
import type { TransportMode } from '../scenarios/types';
import { describeStep, runStep, type StepResult } from '../steps';
import { Button, Card, Chip, Compare, Label, VerdictText, styles as kit, useReportVerdict, type Verdict } from './kit';
import { useTheme } from './theme';
import { useHarness, useOpenLink } from './update';

const MODES: TransportMode[] = ['ok', 'offline', '429', '413', '415'];

export function FeedbackPanel() {
  const t = useTheme();
  const { session, ops } = useHarness();
  const config = useFeedbackConfig();
  const pending = usePendingReports();
  const log = useStore(session.transport.log$);
  const mode = useStore(session.transport.mode$);
  const offset = useStore(session.offset$);
  const want = session.case.expect.feedback;
  const [kind, setKind] = useState<FeedbackKind | null>(null);
  const [message, setMessage] = useState('');
  const [email, setEmail] = useState('');
  const [shot, setShot] = useState<Attachment | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [preview, setPreview] = useState<FeedbackReport | null>(null);
  const [steps, setSteps] = useState<StepResult[]>([]);

  const configRows = want?.config
    ? Object.entries(want.config).map(([key, value]) => {
        const got = (config as unknown as Record<string, unknown>)[key];
        return { key, want: JSON.stringify(value), got: JSON.stringify(got), ok: JSON.stringify(value) === JSON.stringify(got) };
      })
    : [];
  const stepVerdict: Verdict | null = want?.steps?.length
    ? steps.some((s) => !s.ok)
      ? 'FAIL'
      : steps.length === want.steps.length
        ? 'PASS'
        : 'WAITING'
    : null;
  const verdict: Verdict = configRows.some((r) => !r.ok) ? 'FAIL' : (stepVerdict ?? 'PASS');
  useReportVerdict('feedback', verdict);

  const draft = () => ({
    kind: kind ?? config.kinds[0] ?? 'bug',
    message,
    ...(email ? { email } : {}),
    ...(shot ? { attachments: [shot] } : {}),
  });
  const toggleShot = async (on: boolean) => {
    if (!on) return setShot(null);
    setShot((await ops.feedback.captureScreen()) ?? null);
  };

  return (
    <Card title="Feedback" testID="feedback-panel">
      <Label testID="feedback-config" style={{ fontSize: 13 }}>
        {`${config.enabled ? 'enabled' : 'off'} · email ${config.email} · kinds ${config.kinds.join(',')} · max ${config.maxLength} · screenshot ${config.screenshot ? 'on' : 'off'} · shake ${config.shake ? 'on' : 'off'}`}
      </Label>
      {configRows.map((r) => (
        <Compare key={r.key} name={r.key} want={r.want} got={r.got} ok={r.ok} />
      ))}
      {!config.enabled ? (
        <Label testID="feedback-off" style={{ color: t.fail }}>
          Feedback is off for this device: an app would hide its entry points.
        </Label>
      ) : null}

      <View style={kit.row}>
        {config.kinds.map((k) => (
          <Chip key={k} testID={`feedback-kind-${k}`} label={k} selected={(kind ?? config.kinds[0]) === k} onPress={() => setKind(k)} />
        ))}
      </View>
      <TextInput
        testID="feedback-message"
        accessibilityLabel="Message"
        placeholder="What happened?"
        placeholderTextColor={t.muted}
        value={message}
        onChangeText={setMessage}
        multiline
        style={{ minHeight: 64, borderWidth: 1, borderColor: t.border, borderRadius: 8, padding: 8, color: t.text, fontSize: 15 }}
      />
      <Label muted style={{ fontSize: 12 }} testID="feedback-count">{`${message.trim().length}/${config.maxLength}`}</Label>
      {config.email !== 'hidden' ? (
        <TextInput
          testID="feedback-email"
          accessibilityLabel="Email"
          placeholder={config.email === 'required' ? 'Email (required)' : 'Email (optional)'}
          placeholderTextColor={t.muted}
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          keyboardType="email-address"
          style={{ borderWidth: 1, borderColor: t.border, borderRadius: 8, padding: 8, color: t.text, fontSize: 15, minHeight: 40 }}
        />
      ) : null}
      {config.screenshot ? (
        <View style={[kit.row, { alignItems: 'center' }]}>
          <Switch testID="feedback-screenshot" accessibilityLabel="Attach screenshot" value={!!shot} onValueChange={(v) => void toggleShot(v)} />
          <Label>Attach screenshot</Label>
        </View>
      ) : null}
      {shot ? (
        <View style={[kit.row, { alignItems: 'center' }]}>
          {shot.data ? (
            <Image testID="feedback-screenshot-preview" source={{ uri: `data:${shot.contentType};base64,${shot.data}` }} style={{ width: 60, height: 120, borderRadius: 6 }} resizeMode="contain" />
          ) : null}
          <Label testID="feedback-screenshot-bytes" muted>{`${shot.filename} · ${shot.bytes ?? 0} bytes`}</Label>
        </View>
      ) : null}
      <View style={kit.row}>
        <Button kind="secondary" testID="feedback-preview" label="Preview" onPress={async () => setPreview(await ops.feedback.preview(draft()))} />
        <Button
          testID="feedback-send"
          label="Send"
          onPress={async () => {
            const r = await ops.feedback.submit(draft());
            setResult(statusOf(r));
            if (r.status === 'sent' || r.status === 'queued' || r.status === 'failed') setMessage('');
          }}
        />
      </View>
      <Label testID="feedback-result" style={{ fontWeight: '700' }}>{`result: ${result ?? '—'}`}</Label>
      <Label testID="feedback-pending">{`pending: ${pending}`}</Label>
      {preview ? (
        <Text testID="feedback-preview-json" style={[kit.mono, { color: t.muted, backgroundColor: t.code, padding: 6, borderRadius: 6 }]}>
          {JSON.stringify(
            { ...preview, attachments: preview.attachments.map((a) => ({ ...a, data: a.data ? `<${a.data.length} base64 chars>` : null })) },
            null,
            1,
          )}
        </Text>
      ) : null}

      <Text style={{ color: t.muted, fontSize: 12, fontWeight: '600', marginTop: 4 }}>FAKE ENDPOINT (webhookSink)</Text>
      <View style={kit.row}>
        {MODES.map((m) => (
          <Chip key={m} testID={`transport-${m}`} label={m} selected={mode === m} onPress={() => session.transport.setMode(m)} />
        ))}
      </View>
      <View style={kit.row}>
        <Button kind="secondary" testID="clock-advance" label="Skip 1 h" onPress={() => session.advance(60)} />
        <Button kind="secondary" testID="feedback-flush" label="Flush queue" onPress={() => void ops.feedback.flush()} />
      </View>
      <Label testID="clock-offset" muted style={{ fontSize: 13 }}>{`clock +${Math.round(offset / 60_000)} min`}</Label>
      <Label testID="transport-requests">{`requests: ${log.length}`}</Label>
      {log.map((e) => (
        <Text key={e.n} testID={`transport-log-${e.n}`} style={{ color: t.muted, fontSize: 13 }}>
          {`#${e.n} ${e.status} · ${e.kind} · ${e.attachments} attachment(s) · ${e.reportId.slice(0, 8)}`}
        </Text>
      ))}

      {want?.steps?.length ? (
        <>
          <Text style={{ color: t.muted, fontSize: 12, fontWeight: '600', marginTop: 4 }}>SCRIPTED STEPS</Text>
          {want.steps.map((s, i) => (
            <Text key={i} testID={`step-${i}`} style={{ color: steps[i] ? (steps[i]!.ok ? t.pass : t.fail) : t.text, fontSize: 13 }}>
              {`${i + 1}. ${describeStep(s)}${steps[i] ? `  [got ${steps[i]!.status ?? '-'}, pending ${steps[i]!.pending}, requests ${steps[i]!.requests}, prompt ${steps[i]!.prompt ?? 'none'}${steps[i]!.leaked ? ', MESSAGE LEAKED' : ''}]` : ''}`}
            </Text>
          ))}
          <View style={[kit.row, { alignItems: 'center' }]}>
            <Button
              kind="secondary"
              testID="steps-run"
              label="Run steps"
              onPress={async () => {
                const out: StepResult[] = [];
                for (const s of want.steps!) {
                  out.push(await runStep(ops, session, s, () => ops.feedback.captureScreen()));
                  setSteps([...out]);
                }
              }}
            />
            {stepVerdict ? <VerdictText testID="verdict-steps" verdict={stepVerdict} /> : null}
          </View>
        </>
      ) : null}
      <View style={kit.row}>
        <Label muted>Feedback:</Label>
        <VerdictText testID="verdict-feedback" verdict={verdict} />
      </View>
    </Card>
  );
}

export function ThreadsPanel() {
  const t = useTheme();
  const { session, ops } = useHarness();
  const threads = useThreads();
  const openLink = useOpenLink();
  const [open, setOpen] = useState<string | null>(null);
  const [messages, setMessages] = useState<ThreadMessage[]>([]);
  const [reply, setReply] = useState('');
  const want = session.case.expect.threads;
  const load = async (token: string) => {
    setOpen(token);
    setMessages(await ops.feedback.messages(token));
  };
  return (
    <Card title="Reply threads" testID="threads-panel">
      {want ? <Label muted testID="exp-threads">{`expected after send + refresh: ${want.count} thread · ${want.unread} unread`}</Label> : null}
      <Label testID="threads-count">{`threads: ${threads.length}`}</Label>
      <Button kind="secondary" testID="threads-refresh" label="Refresh threads" onPress={() => void ops.feedback.refreshThreads()} />
      {threads.map((th, i) => (
        <View key={th.token} style={[kit.row, { alignItems: 'center' }]}>
          <Button kind="secondary" testID={`thread-${i}`} label={`Open ${th.token}`} onPress={() => void load(th.token)} />
          <Label testID={`thread-${i}-unread`}>{`unread ${th.unread}`}</Label>
        </View>
      ))}
      {open ? (
        <View testID="thread-open" style={{ gap: 8 }}>
          {messages.map((m, j) => (
            <View
              key={m.id}
              testID={`thread-message-${j}`}
              style={{ alignSelf: m.from === 'user' ? 'flex-end' : 'flex-start', maxWidth: '90%', backgroundColor: m.from === 'user' ? t.accent : t.banner, padding: 10, borderRadius: 12 }}
            >
              <Text style={{ color: m.from === 'user' ? t.accentText : t.muted, fontSize: 11 }}>{m.from === 'user' ? 'You' : 'Team'}</Text>
              <PlatformText
                source={m.body}
                format={m.from === 'team' ? 'markdown' : 'plain'}
                style={{ color: m.from === 'user' ? t.accentText : t.text, fontSize: 15 }}
                linkStyle={{ color: t.accent }}
                onLink={openLink}
              />
            </View>
          ))}
          <TextInput
            testID="thread-reply-input"
            accessibilityLabel="Reply"
            placeholder="Reply"
            placeholderTextColor={t.muted}
            value={reply}
            onChangeText={setReply}
            style={{ borderWidth: 1, borderColor: t.border, borderRadius: 8, padding: 8, color: t.text, minHeight: 40 }}
          />
          <View style={kit.row}>
            <Button
              testID="thread-reply-send"
              label="Reply"
              onPress={async () => {
                if (await ops.feedback.reply(open, reply)) {
                  setReply('');
                  await load(open);
                }
              }}
            />
            <Button
              kind="secondary"
              testID="thread-mark-read"
              label="Mark read"
              onPress={async () => {
                await ops.feedback.markRead(open);
                await ops.feedback.refreshThreads();
              }}
            />
          </View>
        </View>
      ) : null}
    </Card>
  );
}
