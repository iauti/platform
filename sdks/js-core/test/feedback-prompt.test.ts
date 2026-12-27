import { describe, expect, it } from 'vitest';
import {
  bundledConfig,
  createPlatform,
  definePlugin,
  feedback,
  memorySink,
  type CapturedError,
  type FeedbackPrompt,
  type Manifest,
} from '../src';

const INFO = { platform: 'ios', version: '1.4.0' };
const ON: Manifest = { schemaVersion: 1, feedback: { onError: true } };

function client(manifest: Manifest | null, opts: { cooldownMs?: number; shake?: boolean; errorSource?: boolean } = {}) {
  let clock = Date.parse('2026-12-22T10:00:00Z');
  const sink = memorySink();
  const shakes = new Set<() => void>();
  const errors = new Set<(e: CapturedError) => void>();
  const prompts: unknown[] = [];
  let ops = createPlatform({ app: 'test', onError: () => {}, now: () => clock })
    .use(
      definePlugin({
        name: 'shaker',
        provides: {
          platform: {
            info: () => INFO,
            storage: (() => {
              const m = new Map<string, string>();
              return { get: (k: string) => m.get(k) ?? null, set: (k: string, v: string) => void m.set(k, v), remove: (k: string) => void m.delete(k) };
            })(),
            onShake: (l) => {
              shakes.add(l);
              return () => shakes.delete(l);
            },
          },
        },
        hooks: { onFeedbackPrompt: (e) => void prompts.push(e) },
      }),
    )
    .use(sink);
  if (manifest) ops = ops.use(bundledConfig(manifest));
  if (opts.errorSource)
    ops = ops.use(
      definePlugin({
        name: 'tracker',
        provides: {
          errorSource: {
            name: 'tracker',
            onError: (l) => {
              errors.add(l);
              return () => errors.delete(l);
            },
          },
        },
      }),
    );
  const platform = ops.with(feedback(opts.cooldownMs !== undefined ? { errorCooldownMs: opts.cooldownMs } : {}));
  return {
    ops: platform,
    sink,
    shakes,
    errors,
    prompts,
    advance: (ms: number) => void (clock += ms),
  };
}

describe('feedback.reportError', () => {
  it('raises an error prompt when the manifest sets onError', async () => {
    const { ops, prompts } = client(ON);
    await ops.start();
    expect(ops.feedback.config$.get().onError).toBe(true);
    expect(ops.feedback.reportError(new TypeError('cannot read x of undefined'), { eventId: 'evt-9' })).toBe(true);
    expect(ops.feedback.prompt$.get()).toEqual<FeedbackPrompt>({
      trigger: 'error',
      action: 'ask',
      screenshotMode: 'offer',
      at: Date.parse('2026-12-22T10:00:00Z'),
      eventId: 'evt-9',
      errorName: 'TypeError',
    });
    expect(prompts).toEqual([{ trigger: 'error', action: 'ask', errorName: 'TypeError', eventId: 'evt-9' }]);
  });

  it('does nothing when onError is off or feedback is off', async () => {
    for (const manifest of [null, { schemaVersion: 1, feedback: { shake: true } }, { schemaVersion: 1, feedback: { enabled: false, onError: true } }] as const) {
      const { ops, prompts } = client(manifest as Manifest | null);
      await ops.start();
      expect(ops.feedback.reportError(new Error('x'))).toBe(false);
      expect(ops.feedback.prompt$.get()).toBeNull();
      expect(prompts).toEqual([]);
    }
  });

  it('does nothing before the client started', () => {
    const { ops } = client(ON);
    expect(ops.feedback.reportError(new Error('early'))).toBe(false);
    expect(ops.feedback.prompt$.get()).toBeNull();
  });

  it('raises at most one error prompt per cooldown, default 5 minutes', async () => {
    const { ops, advance } = client(ON);
    await ops.start();
    expect(ops.feedback.reportError(new Error('a'))).toBe(true);
    ops.feedback.dismissPrompt();
    advance(4 * 60_000);
    expect(ops.feedback.reportError(new Error('b'))).toBe(false);
    expect(ops.feedback.prompt$.get()).toBeNull();
    advance(60_000);
    expect(ops.feedback.reportError(new RangeError('c'))).toBe(true);
    expect(ops.feedback.prompt$.get()?.errorName).toBe('RangeError');
  });

  it('takes the cooldown as an option', async () => {
    const { ops, advance } = client(ON, { cooldownMs: 1000 });
    await ops.start();
    expect(ops.feedback.reportError(new Error('a'))).toBe(true);
    advance(1000);
    expect(ops.feedback.reportError(new Error('b'))).toBe(true);
  });

  it('never keeps the message or stack, nor a name that is not an identifier', async () => {
    const { ops, sink } = client(ON);
    await ops.start();
    const secret = 'token sk-123 for anna@example.com';
    const e = new Error(secret);
    e.name = 'Error: ' + secret;
    expect(ops.feedback.reportError(e, { eventId: 'not an id ' + secret, source: secret })).toBe(true);
    expect(ops.feedback.prompt$.get()).toEqual({ trigger: 'error', action: 'ask', screenshotMode: 'offer', at: expect.any(Number) });
    expect((await ops.feedback.submit({ message: 'it broke' })).status).toBe('sent');
    expect(JSON.stringify(sink.reports)).not.toContain('sk-123');
    expect(JSON.stringify(sink.reports)).not.toContain('anna@');
  });

  it('a thrown string or a plain value gives no error name', async () => {
    const { ops } = client(ON, { cooldownMs: 0 });
    await ops.start();
    for (const value of ['TypeError', 42, null, undefined, { name: 7 }]) {
      ops.feedback.dismissPrompt();
      expect(ops.feedback.reportError(value)).toBe(true);
      expect(ops.feedback.prompt$.get()?.errorName).toBeUndefined();
    }
  });

  it('links the next report to the error and clears the prompt', async () => {
    const { ops, sink } = client(ON);
    await ops.start();
    ops.feedback.setContext({ screen: 'export' });
    ops.feedback.reportError(new TypeError('boom'), { eventId: 'evt-1', source: 'boundary' });
    const preview = await ops.feedback.preview({ message: 'Export crashed' });
    expect(preview.context).toEqual({
      trigger: 'error',
      'error.name': 'TypeError',
      'error.source': 'boundary',
      'sentry.event': 'evt-1',
      screen: 'export',
    });
    expect((await ops.feedback.submit({ message: 'Export crashed' })).status).toBe('sent');
    expect(sink.reports[0]?.context).toEqual(preview.context);
    expect(ops.feedback.prompt$.get()).toBeNull();
    await ops.feedback.submit({ message: 'later, unrelated' });
    expect(sink.reports[1]?.context).toEqual({ screen: 'export' });
  });

  it('a dismissed prompt links nothing', async () => {
    const { ops, sink } = client(ON);
    await ops.start();
    ops.feedback.reportError(new TypeError('boom'), { eventId: 'evt-1' });
    ops.feedback.dismissPrompt();
    await ops.feedback.submit({ message: 'x' });
    expect(sink.reports[0]?.context).toEqual({});
  });

  it("the prompt's event id wins over a plugin's last event id", async () => {
    const { ops } = client(ON);
    const withPlugin = ops.use(definePlugin({ name: 'sentry-ish', context: () => ({ 'sentry.event': 'last' }) }));
    await withPlugin.start();
    withPlugin.feedback.reportError(new Error('x'), { eventId: 'prompted' });
    expect((await withPlugin.feedback.preview({ message: 'x' })).context['sentry.event']).toBe('prompted');
  });

  it('an invalid draft keeps the prompt', async () => {
    const { ops } = client(ON);
    await ops.start();
    ops.feedback.reportError(new Error('x'));
    expect(await ops.feedback.submit({ message: ' ' })).toEqual({ status: 'invalid', error: 'empty' });
    expect(ops.feedback.prompt$.get()?.trigger).toBe('error');
  });

  it('errors from an errorSource port raise prompts while onError is on', async () => {
    const { ops, errors } = client(ON, { errorSource: true });
    await ops.start();
    expect(errors.size).toBe(1);
    for (const l of errors) l({ errorName: 'TypeError', eventId: 'abc123' });
    expect(ops.feedback.prompt$.get()).toMatchObject({ trigger: 'error', errorName: 'TypeError', eventId: 'abc123', source: 'tracker' });
  });

  it('does not subscribe to the errorSource while onError is off', async () => {
    const { ops, errors } = client({ schemaVersion: 1 }, { errorSource: true });
    await ops.start();
    expect(errors.size).toBe(0);
  });
});

describe('feedback.prompt$ and shake', () => {
  it('a shake raises a shake prompt while someone watches prompt$', async () => {
    const { ops, shakes, sink, prompts } = client({ schemaVersion: 1, feedback: { shake: true } });
    await ops.start();
    expect(shakes.size).toBe(0);
    const seen: (FeedbackPrompt | null)[] = [];
    const off = ops.feedback.prompt$.subscribe((p) => seen.push(p));
    expect(shakes.size).toBe(1);
    for (const l of shakes) l();
    expect(seen).toEqual([{ trigger: 'shake', action: 'ask', screenshotMode: 'offer', at: expect.any(Number) }]);
    expect(prompts).toEqual([{ trigger: 'shake', action: 'ask' }]);
    await ops.feedback.submit({ message: 'shaken' });
    expect(sink.reports[0]?.context).toEqual({ trigger: 'shake' });
    off();
    expect(shakes.size).toBe(0);
  });

  it('onShake keeps working on its own', async () => {
    const { ops, shakes } = client({ schemaVersion: 1, feedback: { shake: true } });
    await ops.start();
    let n = 0;
    const off = ops.feedback.onShake(() => n++);
    for (const l of shakes) l();
    expect(n).toBe(1);
    expect(ops.feedback.prompt$.get()).toBeNull();
    off();
    expect(shakes.size).toBe(0);
  });

  it('an error does not replace a fresh shake prompt', async () => {
    const { ops, shakes } = client({ schemaVersion: 1, feedback: { shake: true, onError: true } });
    await ops.start();
    const off = ops.feedback.prompt$.subscribe(() => {});
    for (const l of shakes) l();
    expect(ops.feedback.reportError(new Error('x'))).toBe(false);
    expect(ops.feedback.prompt$.get()?.trigger).toBe('shake');
    off();
  });
});

describe('feedback triggers', () => {
  function device(storage = new Map<string, string>()) {
    const screenshots = new Set<() => void>();
    let captures = 0;
    const plugin = definePlugin({
      name: 'device',
      provides: {
        platform: {
          info: () => INFO,
          storage: { get: (k: string) => storage.get(k) ?? null, set: (k: string, v: string) => void storage.set(k, v), remove: (k: string) => void storage.delete(k) },
          onScreenshot: (l) => {
            screenshots.add(l);
            return () => screenshots.delete(l);
          },
          captureScreen: async () => {
            captures += 1;
            return { filename: 'screen.jpg', contentType: 'image/jpeg', data: 'AAAA' };
          },
        },
      },
    });
    return { plugin, storage, screenshots, captures: () => captures };
  }
  const manifest = (triggers: Manifest['feedback']): Manifest => ({ schemaVersion: 1, feedback: triggers });

  it("keeps the user's switch on the device across launches", async () => {
    const d = device();
    const m = manifest({ triggers: { shake: { action: 'form', userCanDisable: true } } });
    const first = createPlatform({ app: 't', onError: () => {} }).use(d.plugin).use(memorySink()).use(bundledConfig(m)).with(feedback());
    await first.start();
    expect(first.feedback.triggerEnabled('shake')).toBe(true);
    await first.feedback.setTriggerEnabled('shake', false);
    expect(first.feedback.triggerEnabled('shake')).toBe(false);
    const again = createPlatform({ app: 't', onError: () => {} }).use(device(d.storage).plugin).use(memorySink()).use(bundledConfig(m)).with(feedback());
    await again.start();
    expect(again.feedback.triggerEnabled('shake')).toBe(false);
    expect(again.feedback.switches$.get()).toEqual([{ trigger: 'shake', on: false }]);
    expect(await again.feedback.trigger('shake')).toBe(false);
  });

  it('listens for system screenshots only while the prompt is watched and the trigger is on', async () => {
    const d = device();
    const ops = createPlatform({ app: 't', onError: () => {} })
      .use(d.plugin)
      .use(memorySink())
      .use(bundledConfig(manifest({ triggers: { screenshot: { action: 'ask', userCanDisable: true } } })))
      .with(feedback());
    await ops.start();
    expect(d.screenshots.size).toBe(0);
    const off = ops.feedback.prompt$.subscribe(() => {});
    expect(d.screenshots.size).toBe(1);
    await ops.feedback.setTriggerEnabled('screenshot', false);
    expect(d.screenshots.size).toBe(0);
    await ops.feedback.setTriggerEnabled('screenshot', true);
    expect(d.screenshots.size).toBe(1);
    off();
    expect(d.screenshots.size).toBe(0);
  });

  it('trigger() raises the prompt an app detected itself, capturing first for attach', async () => {
    const d = device();
    const ops = createPlatform({ app: 't', onError: () => {} })
      .use(d.plugin)
      .use(memorySink())
      .use(bundledConfig(manifest({ triggers: { shake: { action: 'form', screenshot: 'attach', kind: 'bug' } } })))
      .with(feedback());
    await ops.start();
    expect(await ops.feedback.trigger('screenshot')).toBe(false);
    expect(await ops.feedback.trigger('shake')).toBe(true);
    expect(d.captures()).toBe(1);
    expect(ops.feedback.prompt$.get()).toMatchObject({
      trigger: 'shake',
      action: 'form',
      kind: 'bug',
      screenshotMode: 'attach',
      screenshot: { filename: 'screen.jpg' },
    });
  });
});
