import { describe, expect, it, vi } from 'vitest';
import {
  PlatformSetupError,
  bundledConfig,
  createPlatform,
  definePlugin,
  feedback,
  memoryPlatform,
  memorySink,
  memoryStorage,
  notices,
  retryable,
  review,
  storeLinksFor,
  updates,
  type FeedbackReport,
  type Manifest,
} from '../src';

const INFO = { platform: 'ios', version: '1.4.0', build: 40, osVersion: '17.0', locale: 'de-AT', region: 'AT' };
const MANIFEST: Manifest = {
  schemaVersion: 1,
  manifestVersion: 5,
  platforms: { ios: { minimum: '1.0.0', latest: '1.5.0', storeUrl: 'https://apps.apple.com/app/id1' } },
  notices: [{ id: 'hello', text: { en: { title: 'Hi' }, de: { title: 'Hallo' } } }],
  review: { moments: [{ id: 'export_done', minSessions: 2 }] },
};

const base = (opts: { storage?: ReturnType<typeof memoryStorage>; now?: () => number } = {}) =>
  createPlatform({ app: 'test', onError: () => {}, ...(opts.now ? { now: opts.now } : {}) }).use(
    memoryPlatform(INFO, { storage: opts.storage ?? memoryStorage() }),
  );

describe('start', () => {
  it('applies a manifest that arrives after the start budget instead of dropping it', async () => {
    let answer: (m: Manifest) => void = () => {};
    const slow = definePlugin({
      name: 'slow',
      provides: { configSource: { name: 'slow', load: () => new Promise<Manifest>((r) => (answer = r)) } },
    });
    const ops = createPlatform({ app: 'test', onError: () => {}, timeouts: { config: 10 } })
      .use(memoryPlatform(INFO))
      .use(slow)
      .with(updates());
    expect((await ops.start()).source).toBe('none');
    answer(MANIFEST);
    await vi.waitFor(() => expect(ops.updates.get()).toMatchObject({ outcome: 'recommended', target: '1.5.0' }));
  });

  it('needs a platform plugin', async () => {
    await expect(createPlatform({ app: 'x' }).start()).rejects.toBeInstanceOf(PlatformSetupError);
  });

  it('needs the ports a module requires', async () => {
    await expect(base().with(feedback()).start()).rejects.toThrow(/feedbackSinks/);
  });

  it('starts without a review presenter; moments answer unavailable', async () => {
    const ops = base().use(bundledConfig(MANIFEST)).with(review());
    await expect(ops.start()).resolves.toMatchObject({ source: 'remote' });
    expect((await ops.review.moment('nope')).shown).toBe(false);
  });

  it('evaluates the remote manifest', async () => {
    const ops = base().use(bundledConfig(MANIFEST)).with(updates()).with(notices());
    const result = await ops.start();
    expect(result.source).toBe('remote');
    expect(ops.updates.get()).toMatchObject({ outcome: 'recommended', target: '1.5.0', visible: true });
    expect(ops.notices.get().map((n) => n.id)).toEqual(['hello']);
    expect(ops.notices.text(ops.notices.get()[0] as never)?.title).toBe('Hallo');
  });

  it('fails open on a throwing config source and keeps the cached manifest', async () => {
    const storage = memoryStorage();
    await base({ storage }).use(bundledConfig(MANIFEST)).with(updates()).start();
    const broken = definePlugin({
      name: 'broken',
      provides: { configSource: { name: 'broken', load: async () => Promise.reject(new Error('offline')) } },
    });
    const ops = base({ storage }).use(broken).with(updates());
    expect((await ops.start()).source).toBe('cache');
    expect(ops.updates.get().outcome).toBe('recommended');
  });

  it('does not wait longer than the config budget', async () => {
    const slow = definePlugin({
      name: 'slow',
      provides: { configSource: { name: 'slow', load: () => new Promise((r) => setTimeout(() => r(MANIFEST), 5000)) } },
    });
    const ops = createPlatform({ app: 't', timeouts: { config: 30 }, onError: () => {} })
      .use(memoryPlatform(INFO))
      .use(slow)
      .with(updates());
    const started = Date.now();
    expect((await ops.start()).source).toBe('none');
    expect(Date.now() - started).toBeLessThan(1000);
    expect(ops.updates.get().outcome).toBe('none');
  });

  it('the last plugin providing a port wins', async () => {
    const ops = base()
      .use(bundledConfig({ schemaVersion: 1, platforms: { ios: { latest: '9.0.0' } } }))
      .use(bundledConfig(MANIFEST))
      .with(updates());
    await ops.start();
    expect(ops.updates.get().target).toBe('1.5.0');
  });

  it('refuses plugins built for a newer API', async () => {
    const onError = vi.fn();
    const ops = createPlatform({ app: 't', onError })
      .use(memoryPlatform(INFO))
      .use({ name: 'future', apiVersion: 99, provides: { configSource: { name: 'f', load: async () => MANIFEST } } })
      .with(updates());
    expect((await ops.start()).source).toBe('none');
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ plugin: 'future' }));
  });

  it('plugin facts and app facts reach the rules', async () => {
    const manifest: Manifest = {
      schemaVersion: 1,
      rules: [{ id: 'pro', when: { facts: [{ fact: 'plan', eq: 'pro' }, { fact: 'docs', gte: 10 }] }, outcome: 'notice' }],
    };
    const ops = base()
      .use(definePlugin({ name: 'plan', facts: () => ({ plan: 'pro' }) }))
      .use(bundledConfig(manifest))
      .with(updates());
    await ops.start();
    expect(ops.updates.get().outcome).toBe('none');
    ops.setFacts({ docs: 12 });
    expect(ops.updates.get()).toMatchObject({ outcome: 'notice', ruleId: 'pro' });
  });

  it('a throwing hook does not break anything', async () => {
    const ops = base()
      .use(definePlugin({ name: 'bad-hook', hooks: { onUpdateOutcome: () => { throw new Error('boom'); } } }))
      .use(bundledConfig(MANIFEST))
      .with(updates());
    await ops.start();
    expect(ops.updates.get().outcome).toBe('recommended');
  });

  it('dismiss hides a recommended update until the target changes', async () => {
    const storage = memoryStorage();
    const ops = base({ storage }).use(bundledConfig(MANIFEST)).with(updates());
    await ops.start();
    await ops.updates.dismiss();
    expect(ops.updates.get()).toMatchObject({ dismissed: true, visible: false });
    const again = base({ storage }).use(bundledConfig(MANIFEST)).with(updates());
    await again.start();
    expect(again.updates.get().visible).toBe(false);
  });

  const withText = (target: string, body: string): Manifest => ({
    ...MANIFEST,
    platforms: { ios: { ...MANIFEST.platforms!.ios!, latest: target, message: { en: { title: 'Update', body } } } },
  });
  /** A config source whose answers the test hands out one at a time. */
  const controlled = () => {
    const waiting: ((m: Manifest) => void)[] = [];
    const ready: Manifest[] = [];
    const plugin = definePlugin({
      name: 'remote',
      provides: {
        configSource: {
          name: 'remote',
          load: () => {
            const next = ready.shift();
            return next ? Promise.resolve(next) : new Promise<Manifest>((r) => waiting.push(r));
          },
        },
      },
    });
    const answer = (m: Manifest) => {
      const w = waiting.shift();
      if (w) w(m);
      else ready.push(m);
    };
    return { plugin, answer };
  };

  it('shows a recommended prompt only with the freshest text of this launch', async () => {
    const storage = memoryStorage();
    await storage.set('platform:test:manifest', JSON.stringify(withText('1.5.0', 'old text')));
    const remote = controlled();
    const ops = base({ storage }).use(remote.plugin).with(updates());
    const starting = ops.start();
    await vi.waitFor(() => expect(ops.updates.get().outcome).toBe('recommended'));
    expect(ops.updates.get()).toMatchObject({ settled: false, visible: false }); // cached text only
    remote.answer(withText('1.5.0', 'new text'));
    await starting;
    expect(ops.updates.get()).toMatchObject({ settled: true, visible: true });
    expect(ops.updates.text()?.body).toBe('new text');
  });

  it('new text for the same target is a new prompt; the same text stays dismissed', async () => {
    const storage = memoryStorage();
    const remote = controlled();
    const ops = base({ storage }).use(remote.plugin).with(updates());
    const starting = ops.start();
    remote.answer(withText('1.5.0', 'first'));
    await starting;
    const first = ops.updates.get().promptKey;
    await ops.updates.dismiss();
    expect(ops.updates.get().visible).toBe(false);
    const refreshing = ops.refresh();
    remote.answer(withText('1.5.0', 'first'));
    await refreshing;
    expect(ops.updates.get()).toMatchObject({ promptKey: first, dismissed: true, visible: false });
    const again = ops.refresh();
    remote.answer(withText('1.5.0', 'second, with what is new'));
    await again;
    expect(ops.updates.get().promptKey).not.toBe(first);
    expect(ops.updates.get()).toMatchObject({ dismissed: false, visible: true, target: '1.5.0' });
  });

  it('remembers every dismissed prompt, not only the last one (bounded)', async () => {
    const storage = memoryStorage();
    const remote = controlled();
    const ops = base({ storage }).use(remote.plugin).with(updates());
    let started = false;
    const show = async (target: string) => {
      const p = started ? ops.refresh() : ops.start();
      started = true;
      remote.answer(withText(target, `get ${target}`));
      await p;
    };
    await show('1.5.0');
    await ops.updates.dismiss(); // A
    await show('1.6.0');
    await ops.updates.dismiss(); // B
    await show('1.5.0'); // A again: still dismissed
    expect(ops.updates.get()).toMatchObject({ target: '1.5.0', dismissed: true, visible: false });
    for (let i = 0; i < 25; i++) {
      await show(`2.0.${i}`);
      await ops.updates.dismiss();
    }
    const kept = JSON.parse((await storage.get('platform:test:update.dismissedKeys')) ?? '[]') as string[];
    expect(kept).toHaveLength(20);
    expect(kept.at(-1)).toContain(':2.0.24:');
  });

  it('store version lookups soften an update that is not live', async () => {
    const store = definePlugin({
      name: 'store',
      provides: { storeVersion: { name: 'store', latestVersion: async () => '1.4.5' } },
    });
    const ops = base().use(bundledConfig(MANIFEST)).use(store).with(updates());
    await ops.start();
    expect((await ops.updates.check()).reason).toBe('store_not_ready');
  });

  it.each([
    ['recommended', { latest: '1.5.0' }],
    ['required', { minimum: '1.5.0' }],
  ])('%s shows only after the store answers, so it never shows and vanishes', async (_outcome, ios) => {
    for (const [answer, shown] of [['1.4.5', false], [null, true], ['1.5.0', true]] as const) {
      let release: (v: string | null) => void = () => {};
      const latestVersion = () => new Promise<string | null>((r) => (release = r));
      const store = definePlugin({ name: 'store', provides: { storeVersion: { name: 'store', latestVersion } } });
      const ops = base().use(bundledConfig({ schemaVersion: 1, platforms: { ios } })).use(store).with(updates());
      const seen: boolean[] = [];
      ops.updates.state$.subscribe((s) => seen.push(s.visible || s.blocking));
      await ops.start();
      expect(ops.updates.get()).toMatchObject({ settled: true, visible: false, blocking: false });
      release(answer);
      await new Promise((r) => setTimeout(r, 0));
      expect(ops.updates.get().visible).toBe(shown);
      expect(seen.filter(Boolean)).toHaveLength(shown ? 1 : 0);
    }
  });

  it('asks the store about a cached manifest when the source says not modified', async () => {
    const storage = memoryStorage({ 'platform:test:manifest': JSON.stringify(MANIFEST) });
    const latestVersion = vi.fn(async () => '1.4.5');
    const ops = createPlatform({ app: 'test', onError: () => {} })
      .use(memoryPlatform(INFO, { storage }))
      .use(definePlugin({ name: 'config', provides: { configSource: { name: 'config', load: async () => undefined } } }))
      .use(definePlugin({ name: 'store', provides: { storeVersion: { name: 'store', latestVersion } } }))
      .with(updates());
    await ops.start();
    await vi.waitFor(() => expect(ops.updates.get().reason).toBe('store_not_ready'));
    expect(latestVersion).toHaveBeenCalledTimes(1);
  });

  it('shows a block at once, without waiting for the store', async () => {
    const latestVersion = () => new Promise<string>(() => {});
    const ops = base()
      .use(bundledConfig({ schemaVersion: 1, rules: [{ id: 'kill', outcome: 'block' }] }))
      .use(definePlugin({ name: 'store', provides: { storeVersion: { name: 'store', latestVersion } } }))
      .with(updates());
    await ops.start();
    expect(ops.updates.get()).toMatchObject({ outcome: 'block', blocking: true, visible: true });
  });

  it('check() asks the store again while the update is held back', async () => {
    let live = '1.4.5';
    const store = definePlugin({
      name: 'store',
      provides: { storeVersion: { name: 'store', latestVersion: async () => live } },
    });
    const ops = base().use(bundledConfig(MANIFEST)).use(store).with(updates());
    await ops.start();
    expect((await ops.updates.check()).reason).toBe('store_not_ready');
    live = '1.5.0';
    expect(await ops.updates.check()).toMatchObject({ outcome: 'recommended', target: '1.5.0' });
  });
});

describe('feedback', () => {
  const draft = { message: '  Export does nothing  ', kind: 'bug' as const, email: 'a@b.co' };

  it('preview shows everything a sink receives, plugin context included', async () => {
    const sink = memorySink();
    const ops = base()
      .use(bundledConfig(MANIFEST))
      .use(sink)
      .use(definePlugin({ name: 'sentry-ish', context: () => ({ 'sentry.event': 'abc' }) }))
      .with(updates())
      .with(feedback());
    await ops.start();
    ops.feedback.setContext({ screen: 'export' });
    const preview = await ops.feedback.preview(draft);
    expect(preview).toMatchObject({
      message: 'Export does nothing',
      context: { 'sentry.event': 'abc', screen: 'export' },
      app: { id: 'test', version: '1.4.0', platform: 'ios' },
      update: { outcome: 'recommended', manifestVersion: 5 },
    });
    const result = await ops.feedback.submit(draft);
    expect(result.status).toBe('sent');
    expect(sink.reports[0]).toMatchObject({ message: 'Export does nothing', context: preview.context });
  });

  it('validates', async () => {
    const ops = base().use(memorySink()).with(feedback());
    await ops.start();
    expect(await ops.feedback.submit({ message: '   ' })).toEqual({ status: 'invalid', error: 'empty' });
    expect(await ops.feedback.submit({ message: 'x'.repeat(4001) })).toEqual({ status: 'invalid', error: 'too_long' });
    expect(await ops.feedback.submit({ message: 'hi', email: 'nope' })).toEqual({ status: 'invalid', error: 'invalid_email' });
  });

  it('queues on retryable errors, keeps the same id, and sends on flush', async () => {
    let now = 1_000_000;
    const received: FeedbackReport[] = [];
    let online = false;
    const flaky = definePlugin({
      name: 'flaky',
      provides: {
        feedbackSink: {
          name: 'flaky',
          submit: async (r) => {
            if (!online) throw retryable(new Error('offline'));
            received.push(r);
          },
        },
      },
    });
    const storage = memoryStorage();
    const ops = base({ storage, now: () => now }).use(flaky).with(feedback());
    await ops.start();
    const result = await ops.feedback.submit({ message: 'hello' });
    expect(result.status).toBe('queued');
    expect(ops.feedback.pending$.get()).toBe(1);

    // A new launch reads the queue from storage.
    online = true;
    now += 120_000;
    const relaunched = base({ storage, now: () => now }).use(flaky).with(feedback());
    await relaunched.start();
    await relaunched.feedback.flush();
    expect(received).toHaveLength(1);
    expect(received[0]?.id).toBe((result as { id: string }).id);
    expect(relaunched.feedback.pending$.get()).toBe(0);
  });

  it('a final error on the primary sink reports failed; mirrors are best effort', async () => {
    const mirror = memorySink('mirror');
    const bad = definePlugin({
      name: 'bad',
      provides: { feedbackSink: { name: 'bad', submit: async () => Promise.reject(new Error('400')) } },
    });
    const ops = base().use(bad).use(mirror).with(feedback());
    await ops.start();
    expect((await ops.feedback.submit({ message: 'x' })).status).toBe('failed');
    expect(mirror.reports).toHaveLength(1);
  });

  it('strips attachments for sinks that do not take them', async () => {
    const reports: FeedbackReport[] = [];
    const textOnly = definePlugin({
      name: 'mail',
      provides: { feedbackSink: { name: 'mail', acceptsAttachments: false, submit: async (r) => void reports.push(r) } },
    });
    const ops = base().use(textOnly).with(feedback());
    await ops.start();
    await ops.feedback.submit({ message: 'x', attachments: [{ filename: 's.jpg', contentType: 'image/jpeg', data: 'AAAA' }] });
    expect(reports[0]?.attachments).toEqual([]);
  });

  it('uploads attachments through the attachment store first', async () => {
    const sink = memorySink();
    const store = definePlugin({
      name: 'bucket',
      provides: { attachmentStore: { name: 'bucket', upload: async (a, r) => ({ url: `https://b/${r.id}/${a.filename}` }) } },
    });
    const ops = base().use(sink).use(store).with(feedback());
    await ops.start();
    await ops.feedback.submit({ message: 'x', attachments: [{ filename: 's.jpg', contentType: 'image/jpeg', data: 'AAAA' }] });
    expect(sink.reports[0]?.attachments[0]).toMatchObject({ data: null, url: expect.stringMatching(/^https:\/\/b\//) });
  });

  it('threads: token stored, unread counted from team messages', async () => {
    const thread = definePlugin({
      name: 'threads',
      provides: {
        feedbackSink: { name: 'threads', submit: async () => ({ threadToken: 'tok' }) },
        threadSource: {
          name: 'threads',
          messages: async () => [
            { id: '1', from: 'user', body: 'hi', at: '2026-01-01T00:00:00Z' },
            { id: '2', from: 'team', body: 'fixed in 1.5', at: '2026-01-02T00:00:00Z' },
          ],
          reply: async () => {},
        },
      },
    });
    const ops = base({ now: () => Date.parse('2026-01-01T12:00:00Z') }).use(thread).with(feedback());
    await ops.start();
    expect(await ops.feedback.submit({ message: 'x' })).toMatchObject({ status: 'sent', threadToken: 'tok' });
    await ops.feedback.refreshThreads();
    expect(ops.feedback.threads$.get()[0]?.unread).toBe(1);
  });
});

describe('review', () => {
  const presenter = (calls: string[]) =>
    definePlugin({
      name: 'store-review',
      provides: { reviewPresenter: { name: 'store-review', isAvailable: async () => true, request: async () => void calls.push('asked') } },
    });

  it('follows the moment rules and records the prompt', async () => {
    const calls: string[] = [];
    const storage = memoryStorage();
    const first = base({ storage }).use(bundledConfig(MANIFEST)).use(presenter(calls)).with(review());
    await first.start();
    expect(await first.review.moment('export_done')).toEqual({ shown: false, reason: 'min_sessions', decided: true });
    const second = base({ storage }).use(bundledConfig(MANIFEST)).use(presenter(calls)).with(review());
    await second.start();
    expect(await second.review.moment('export_done')).toEqual({ shown: true, reason: 'ok', decided: true });
    expect(await second.review.moment('export_done')).toEqual({ shown: false, reason: 'once_per_version', decided: true });
    expect(calls).toEqual(['asked']);
  });

  it('never prompts while an update is required', async () => {
    const ops = base()
      .use(bundledConfig({ ...MANIFEST, platforms: { ios: { minimum: '2.0.0' } } }))
      .use(presenter([]))
      .with(updates())
      .with(review());
    await ops.start();
    expect(await ops.review.moment('export_done')).toEqual({ shown: false, reason: 'update_pending', decided: true });
  });
});

describe('presence', () => {
  const presence = () => {
    const sent: import('../src').PresenceSnapshot[] = [];
    let fail = false;
    const plugin = definePlugin({
      name: 'presence',
      provides: {
        presence: {
          name: 'presence',
          report: async (s) => {
            if (fail) throw new Error('offline');
            sent.push(s);
          },
        },
      },
    });
    return { plugin, sent, setFail: (v: boolean) => (fail = v) };
  };

  it('checks in on start with version and update outcome, then not again within the interval', async () => {
    const p = presence();
    const storage = memoryStorage();
    const ops = base({ storage }).use(bundledConfig(MANIFEST)).use(p.plugin);
    await ops.start();
    await vi.waitFor(() => expect(p.sent).toHaveLength(1));
    expect(p.sent[0]).toMatchObject({
      app: { id: 'test', platform: 'ios', version: '1.4.0', build: 40 },
      update: { outcome: 'recommended', target: '1.5.0' },
      sessions: 1,
    });
    expect(p.sent[0]?.identity).toBeUndefined();
    expect(await ops.checkIn()).toBe(false);
    const again = base({ storage }).use(bundledConfig(MANIFEST)).use(p.plugin);
    await again.start();
    await again.checkIn();
    expect(p.sent).toHaveLength(1);
  });

  it('sends again after the interval and after a version change', async () => {
    const p = presence();
    const storage = memoryStorage();
    let t = 1_000_000;
    const make = (version: string) =>
      createPlatform({ app: 'test', onError: () => {}, now: () => t, presenceIntervalMs: 1000 })
        .use(memoryPlatform({ ...INFO, version }, { storage }))
        .use(p.plugin);
    await make('1.4.0').start();
    await vi.waitFor(() => expect(p.sent).toHaveLength(1));
    const ops = make('1.4.0');
    await ops.start();
    await ops.checkIn(); // settles the check-in start() fired
    t += 2000;
    expect(await ops.checkIn()).toBe(true);
    await make('1.5.0').start();
    await vi.waitFor(() => expect(p.sent.at(-1)?.app.version).toBe('1.5.0'));
  });

  it('identify merges traits, persists, and reset clears it', async () => {
    const p = presence();
    const storage = memoryStorage();
    const ops = base({ storage }).use(p.plugin);
    await ops.start();
    await ops.identify({ userId: 'u1', traits: { plan: 'pro' } });
    await ops.identify({ pushToken: 'tok', traits: { cohort: 'a' } });
    expect(p.sent.at(-1)?.identity).toEqual({ userId: 'u1', pushToken: 'tok', traits: { plan: 'pro', cohort: 'a' } });
    const relaunched = base({ storage }).use(p.plugin);
    await relaunched.start();
    await relaunched.checkIn({ force: true });
    expect(p.sent.at(-1)?.identity?.userId).toBe('u1');
    await relaunched.resetIdentity();
    expect(p.sent.at(-1)?.identity).toBeUndefined();
  });

  it('identify keeps the push token type with its token, and drops it with a new token', async () => {
    const p = presence();
    const ops = base().use(p.plugin);
    await ops.start();
    await ops.identify({ pushToken: 'ExponentPushToken[a]', pushTokenType: 'expo' });
    expect(p.sent.at(-1)?.identity).toEqual({ pushToken: 'ExponentPushToken[a]', pushTokenType: 'expo' });
    await ops.identify({ userId: 'u1' });
    expect(p.sent.at(-1)?.identity).toEqual({ userId: 'u1', pushToken: 'ExponentPushToken[a]', pushTokenType: 'expo' });
    await ops.identify({ pushToken: 'f0' });
    expect(p.sent.at(-1)?.identity).toEqual({ userId: 'u1', pushToken: 'f0' });
  });

  it('a failed check-in is retried next time and never throws', async () => {
    const p = presence();
    p.setFail(true);
    const ops = base().use(p.plugin);
    await ops.start();
    expect(await ops.checkIn()).toBe(false);
    p.setFail(false);
    expect(await ops.checkIn()).toBe(true);
  });

  it('checks in again with the final decision once the store lookup changes it', async () => {
    const p = presence();
    let release: (v: string) => void = () => {};
    const store = definePlugin({
      name: 'store',
      provides: { storeVersion: { name: 'store', latestVersion: () => new Promise<string>((r) => (release = r)) } },
    });
    const ops = base().use(bundledConfig(MANIFEST)).use(store).use(p.plugin).with(updates());
    await ops.start();
    await vi.waitFor(() => expect(p.sent).toHaveLength(1));
    expect(p.sent[0]?.update).toMatchObject({ outcome: 'recommended', target: '1.5.0' });
    release('1.4.5'); // the store does not serve 1.5.0 yet
    await vi.waitFor(() => expect(p.sent).toHaveLength(2));
    expect(p.sent[1]?.update).toEqual({ outcome: 'none' });
    expect(ops.updates.get()).toMatchObject({ outcome: 'none', reason: 'store_not_ready' });
  });

  it('identify without a presence plugin only stores', async () => {
    const ops = base();
    await ops.start();
    await expect(ops.identify({ userId: 'x' })).resolves.toBeUndefined();
    expect(await ops.checkIn()).toBe(false);
  });
});

describe('openStore', () => {
  const NO_LINK: Manifest = { schemaVersion: 1, platforms: { ios: { latest: '9.0.0' }, android: { latest: '9.0.0' } } };
  const opener = (fail: (url: string) => boolean = () => false) => {
    const opened: string[] = [];
    const openUrl = async (url: string) => {
      opened.push(url);
      if (fail(url)) throw new Error(`no handler for ${url}`);
    };
    return { opened, openUrl };
  };
  const make = async (info: Record<string, unknown>, manifest: Manifest, openUrl: (url: string) => Promise<void>) => {
    const ops = createPlatform({ app: 'test', onError: () => {} })
      .use(memoryPlatform({ version: '1.0.0', ...info } as typeof INFO, { openUrl }))
      .use(bundledConfig(manifest))
      .with(updates());
    await ops.start();
    return ops;
  };

  it('prefers the manifest storeUrl over the built link', async () => {
    const o = opener();
    const ops = await make({ platform: 'ios', appStoreId: '42' }, MANIFEST, o.openUrl);
    await ops.updates.openStore();
    expect(o.opened).toEqual(['https://apps.apple.com/app/id1']);
  });

  it('opens the App Store by its id when the manifest has no link', async () => {
    const o = opener();
    const ops = await make({ platform: 'ios', appStoreId: '6836793095', bundleId: 'com.x' }, NO_LINK, o.openUrl);
    await ops.updates.openStore();
    expect(o.opened).toEqual(['itms-apps://apps.apple.com/app/id6836793095']);
  });

  it('on Android tries the Play app, then the Play website', async () => {
    const o = opener((url) => url.startsWith('market:'));
    const ops = await make({ platform: 'android', bundleId: 'com.example.suitcase' }, NO_LINK, o.openUrl);
    await ops.updates.openStore();
    expect(o.opened).toEqual(['market://details?id=com.example.suitcase', 'https://play.google.com/store/apps/details?id=com.example.suitcase']);
  });

  it('does nothing without a link it can build (iOS by bundle id alone)', async () => {
    const o = opener();
    const ops = await make({ platform: 'ios', bundleId: 'com.x' }, NO_LINK, o.openUrl);
    await ops.updates.openStore();
    expect(o.opened).toEqual([]);
  });

  it('storeLinksFor builds only well-formed links', () => {
    expect(storeLinksFor({ platform: 'ios', appStoreId: 'id123' })).toEqual(['itms-apps://apps.apple.com/app/id123', 'https://apps.apple.com/app/id123']);
    expect(storeLinksFor({ platform: 'macos', appStoreId: 'abc' })).toEqual([]);
    expect(storeLinksFor({ platform: 'android', bundleId: 'not a package' })).toEqual([]);
    expect(storeLinksFor({ platform: 'web', bundleId: 'com.x.y' })).toEqual([]);
  });
});
