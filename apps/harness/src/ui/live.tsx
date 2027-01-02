/**
 * Live: the harness as a real app. The SDK talks to IAUTI Platform Cloud (project "Platform
 * Harness"), so what the dashboard publishes shows up here, and feedback sent here arrives in the
 * dashboard. The live e2e suite drives this screen against a manifest it publishes first.
 */
import { PlatformProvider, PlatformText, reactNativePlatform, UpdatePrompt, useNotices, useStore, useUpdate, type KeyValueStorage, type ThreadMessage } from '@iauti/platform-react-native';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ScrollView, Text, TextInput, View } from 'react-native';
import * as ViewShot from 'react-native-view-shot';
import { buildLiveClient, LIVE_KEY, type LiveOps } from '../live';
import { Button, Card, Label, styles as kit } from './kit';
import { useTheme } from './theme';

const platform = (storage: KeyValueStorage) =>
  reactNativePlatform({ storage, modules: { sensors: null, viewShot: ViewShot } });

export function LiveScreen({ onBack, liveKey = LIVE_KEY }: { onBack(): void; liveKey?: string }) {
  const ops = useMemo(() => buildLiveClient((storage) => platform(storage), liveKey), [liveKey]);
  const [started, setStarted] = useState<string>('starting');
  const [sdkPrompt, setSdkPrompt] = useState(false);
  useEffect(() => {
    ops.start().then(
      (r) => setStarted(`${r.source} · manifest ${r.manifest?.manifestVersion ?? '—'}`),
      (e: unknown) => setStarted(`error: ${e instanceof Error ? e.message : String(e)}`),
    );
  }, [ops]);
  return (
    <PlatformProvider ops={ops}>
      <ScrollView testID="live-screen" contentContainerStyle={{ padding: 16, gap: 12 }} keyboardShouldPersistTaps="handled">
        <Button testID="live-back" kind="secondary" label="Back" onPress={onBack} />
        <Label testID="live-title" style={{ fontSize: 24, fontWeight: '800' }}>Live · IAUTI Platform Cloud</Label>
        <Label testID="live-key" muted style={[kit.mono, { fontSize: 12 }]}>{`project key ${liveKey.slice(0, 12)}…`}</Label>
        <Label testID="live-start" muted>{started}</Label>
        <Refresh ops={ops} onDone={setStarted} />
        <LiveUpdate />
        <Button
          testID="live-sdk-prompt"
          kind="secondary"
          label={sdkPrompt ? 'Hide the SDK update prompt' : 'Show the SDK update prompt (<UpdatePrompt />)'}
          onPress={() => setSdkPrompt((on) => !on)}
        />
        <LiveNotices />
        <LiveFeedback ops={ops} />
      </ScrollView>
      {/* Off by default: the live e2e suite reads this screen, and the prompt is modal. */}
      {sdkPrompt ? <UpdatePrompt testID="live-update-prompt" /> : null}
    </PlatformProvider>
  );
}

function Refresh({ ops, onDone }: { ops: LiveOps; onDone(s: string): void }) {
  const [busy, setBusy] = useState(false);
  return (
    <Button
      testID="live-refresh"
      label={busy ? 'Refreshing…' : 'Refresh from the cloud'}
      disabled={busy}
      onPress={() => {
        setBusy(true);
        Promise.all([ops.refresh(), ops.feedback.refreshThreads()])
          .then(([r]) => onDone(`${r.source} · manifest ${r.manifest?.manifestVersion ?? '—'} · refreshed`))
          .catch((e: unknown) => onDone(`error: ${e instanceof Error ? e.message : String(e)}`))
          .finally(() => setBusy(false));
      }}
    />
  );
}

function LiveUpdate() {
  const update = useUpdate();
  return (
    <Card title="Update" testID="live-update">
      <Label testID="live-update-outcome">{`outcome ${update.outcome ?? 'none'}`}</Label>
      <Label testID="live-update-state" muted style={{ fontSize: 13 }}>{`visible ${update.visible} · blocking ${update.blocking}`}</Label>
      {update.visible && update.text?.title ? <Label testID="live-update-title" style={{ fontWeight: '700' }}>{update.text.title}</Label> : null}
    </Card>
  );
}

function LiveNotices() {
  const t = useTheme();
  const { notices, getText } = useNotices();
  return (
    <Card title="Notices" testID="live-notices">
      <Label testID="live-notices-count" muted>{`${notices.length} notice${notices.length === 1 ? '' : 's'}`}</Label>
      {notices.map((n) => {
        const tx = getText(n);
        return (
          <View key={n.id} testID={`live-notice-${n.id}`} style={{ borderWidth: 1, borderColor: t.border, backgroundColor: t.banner, borderRadius: 10, padding: 12, gap: 6 }}>
            <Text testID={`live-notice-${n.id}-title`} style={{ color: t.text, fontWeight: '700', fontSize: 16 }}>{tx?.title ?? n.id}</Text>
            {tx?.body ? <PlatformText source={tx.body} format={n.format} style={{ color: t.text, fontSize: 15 }} /> : null}
          </View>
        );
      })}
    </Card>
  );
}

function LiveFeedback({ ops }: { ops: LiveOps }) {
  const t = useTheme();
  const threads = useStore(ops.feedback.threads$);
  const [message, setMessage] = useState('');
  const [result, setResult] = useState('');
  const [messages, setMessages] = useState<ThreadMessage[]>([]);

  // Every thread's messages, oldest first: replies can come on any report sent from here.
  const load = useCallback(async () => {
    const all = await Promise.all(threads.map((th) => ops.feedback.messages(th.token)));
    setMessages(all.flat().sort((a, b) => a.at.localeCompare(b.at)));
  }, [ops, threads]);
  useEffect(() => {
    void load();
  }, [load]);

  const send = async () => {
    const shot = await ops.feedback.captureScreen();
    const r = await ops.feedback.submit({ kind: 'bug', message, attachments: shot ? [shot] : [] });
    setResult(r.status === 'sent' ? `sent${shot ? ' with screenshot' : ''}` : r.status === 'invalid' ? `invalid: ${r.error}` : r.status);
    if (r.status === 'sent') setMessage('');
  };

  return (
    <Card title="Feedback" testID="live-feedback">
      <TextInput
        testID="live-feedback-message"
        value={message}
        onChangeText={setMessage}
        placeholder="What went wrong?"
        placeholderTextColor={t.muted}
        multiline
        style={{ color: t.text, borderColor: t.border, borderWidth: 1, borderRadius: 10, padding: 10, minHeight: 64, fontSize: 15 }}
      />
      <Button testID="live-feedback-send" label="Send with screenshot" disabled={!message.trim()} onPress={() => void send()} />
      {result ? <Label testID="live-feedback-result">{result}</Label> : null}
      <Label testID="live-threads-count" muted>{`${threads.length} thread${threads.length === 1 ? '' : 's'}`}</Label>
      {messages.map((m, i) => (
        <View key={m.id} testID={`live-message-${i}`} style={{ alignSelf: m.from === 'team' ? 'flex-start' : 'flex-end', maxWidth: '85%', backgroundColor: m.from === 'team' ? t.accent : t.card, borderColor: t.border, borderWidth: 1, borderRadius: 14, padding: 10 }}>
          <Text style={{ color: m.from === 'team' ? t.accentText : t.muted, fontSize: 11, fontWeight: '700' }}>{m.from === 'team' ? 'Team' : 'You'}</Text>
          <Text testID={`live-message-${i}-body`} style={{ color: m.from === 'team' ? t.accentText : t.text, fontSize: 15 }}>{m.body}</Text>
        </View>
      ))}
    </Card>
  );
}
