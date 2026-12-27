import { describe, expect, it } from 'vitest';
import { bundledConfig, createPlatform, feedback, memoryPlatform, memorySink, updates } from '@iauti/platform';
import { capturedError, isUnhandledEvent, sentry, sentryErrors, type SentryEventLike, type SentryLike, type SentryPluginOptions } from '../src';

function fakeSentry() {
  const tags: Record<string, string> = {};
  const feedbacks: unknown[] = [];
  const S: SentryLike = {
    setTag: (k, v) => void (tags[k] = v),
    lastEventId: () => 'evt-1',
    captureFeedback: (f, h) => void feedbacks.push({ f, h }),
  };
  return { S, tags, feedbacks };
}

describe('sentry plugin', () => {
  it('tags outcomes, links events, mirrors reports', async () => {
    const { S, tags, feedbacks } = fakeSentry();
    const sink = memorySink();
    const ops = createPlatform({ app: 'x', onError: () => {} })
      .use(memoryPlatform({ platform: 'ios', version: '1.0.0' }))
      .use(bundledConfig({ schemaVersion: 1, manifestVersion: 4, rules: [{ id: 'r1', outcome: 'notice' }] }))
      .use(sink)
      .use(sentry(S, { mirrorFeedback: true }))
      .with(updates())
      .with(feedback());
    await ops.start();
    expect(tags).toEqual({ 'platform.manifest': '4', 'platform.outcome': 'notice', 'platform.rule': 'r1' });
    const preview = await ops.feedback.preview({ message: 'crashed' });
    expect(preview.context['sentry.event']).toBe('evt-1');
    expect((await ops.feedback.submit({ message: 'crashed', attachments: [{ filename: 'a.jpg', contentType: 'image/jpeg', data: 'AQID' }] })).status).toBe('sent');
    expect(sink.reports).toHaveLength(1);
    expect(feedbacks[0]).toMatchObject({
      f: { message: '[bug] crashed', associatedEventId: 'evt-1', tags: { 'platform.rule': 'r1' } },
      h: { attachments: [{ filename: 'a.jpg', data: new Uint8Array([1, 2, 3]) }] },
    });
  });

  describe('promptOnError', () => {
    function withProcessors(lastEventId = 'evt-last') {
      const processors: ((e: SentryEventLike) => SentryEventLike | null)[] = [];
      const S: SentryLike = {
        setTag: () => {},
        lastEventId: () => lastEventId,
        addEventProcessor: (p) => void processors.push(p as unknown as (e: SentryEventLike) => SentryEventLike | null),
      };
      return { S, processors, capture: (e: SentryEventLike) => processors.reduce<SentryEventLike | null>((ev, p) => (ev ? p(ev) : ev), e) };
    }
    const client = (S: SentryLike, onError: boolean, options: SentryPluginOptions = { promptOnError: true }) => {
      const sink = memorySink();
      const ops = createPlatform({ app: 'x', onError: () => {} })
        .use(memoryPlatform({ platform: 'ios', version: '1.0.0' }))
        .use(bundledConfig({ schemaVersion: 1, feedback: { onError } }))
        .use(sink)
        .use(sentry(S, options))
        .with(feedback());
      return { ops, sink };
    };
    const tick = () => new Promise((r) => setTimeout(r, 0));

    it('prompts after a captured error and links the report to that event', async () => {
      const { S, processors, capture } = withProcessors();
      const { ops, sink } = client(S, true);
      await ops.start();
      expect(processors).toHaveLength(1);
      const event: SentryEventLike = { event_id: 'evt-42', level: 'error', exception: { values: [{ type: 'Inner' }, { type: 'TypeError', mechanism: { type: 'onerror', handled: false } }] } };
      const copy = structuredClone(event);
      expect(capture(event)).toBe(event);
      expect(event).toEqual(copy);
      await tick();
      expect(ops.feedback.prompt$.get()).toMatchObject({ trigger: 'error', errorName: 'TypeError', eventId: 'evt-42', source: 'sentry' });
      await ops.feedback.submit({ message: 'It crashed' });
      expect(sink.reports[0]?.context).toMatchObject({ trigger: 'error', 'error.name': 'TypeError', 'sentry.event': 'evt-42' });
    });

    it('ignores transactions, feedback and info messages', async () => {
      const { S, capture } = withProcessors();
      const { ops } = client(S, true);
      await ops.start();
      for (const e of [{ type: 'transaction', event_id: 't' }, { type: 'feedback', level: 'info' }, { level: 'info', event_id: 'm' }] as SentryEventLike[])
        expect(capture(e)).toBe(e);
      await tick();
      expect(ops.feedback.prompt$.get()).toBeNull();
      expect(capturedError({ level: 'fatal', event_id: 'f' })).toEqual({ eventId: 'f' });
    });

    it('registers nothing when off, and prompts nothing when the manifest leaves onError off', async () => {
      const off = withProcessors();
      await client(off.S, true, { promptOnError: false }).ops.start();
      expect(off.processors).toHaveLength(0);
      const on = withProcessors();
      const { ops } = client(on.S, false);
      await ops.start();
      expect(on.processors).toHaveLength(0);
    });

    it('adds one processor across refreshes', async () => {
      const { S, processors } = withProcessors();
      const ops = createPlatform({ app: 'x', onError: () => {} })
        .use(memoryPlatform({ platform: 'ios', version: '1.0.0' }))
        .use(bundledConfig({ schemaVersion: 1, feedback: { onError: true } }))
        .use(memorySink())
        .use(sentry(S, { promptOnError: true }))
        .with(feedback());
      await ops.start();
      await ops.refresh();
      await ops.refresh();
      expect(processors).toHaveLength(1);
    });

    it('works without addEventProcessor', async () => {
      const { ops } = client({ setTag: () => {} }, true);
      await expect(ops.start()).resolves.toBeTruthy();
    });

    describe('with a sentryErrors() forwarder from beforeSend', () => {
      // A Sentry stand-in that runs processors, then the app's beforeSend, like the real pipeline.
      function pipeline(beforeSend: (e: SentryEventLike) => SentryEventLike | null) {
        const base = withProcessors('evt-dropped-by-lastEventId');
        const sent: SentryEventLike[] = [];
        const capture = (e: SentryEventLike) => {
          const processed = base.capture(e);
          const out = processed ? beforeSend(processed) : null;
          if (out) sent.push(out);
          return out;
        };
        return { ...base, sent, capture };
      }
      const handled = (id: string): SentryEventLike => ({ event_id: id, level: 'error', exception: { values: [{ type: 'TypeError', mechanism: { type: 'generic', handled: true } }] } });
      const thrown = (id: string): SentryEventLike => ({ event_id: id, level: 'error', exception: { values: [{ type: 'TypeError', mechanism: { type: 'onerror', handled: false } }] } });
      // Like Suitcase: sends unhandled crashes only.
      const unhandledOnly = (errors: ReturnType<typeof sentryErrors>) => (e: SentryEventLike) => {
        const out = e.event_id?.startsWith('crash') ? e : null;
        if (out) errors.forward(out);
        return out;
      };

      it('never prompts or links an event beforeSend drops', async () => {
        const errors = sentryErrors();
        const { S, processors, capture, sent } = pipeline(unhandledOnly(errors));
        const { ops, sink } = client(S, true, { promptOnError: errors });
        await ops.start();
        expect(processors).toHaveLength(0);
        capture(handled('evt-handled'));
        await tick();
        expect(sent).toHaveLength(0);
        expect(ops.feedback.prompt$.get()).toBeNull();
        expect((await ops.feedback.preview({ message: 'hm' })).context['sentry.event']).toBeUndefined();
        await ops.feedback.submit({ message: 'hm' });
        expect(sink.reports[0]?.context['sentry.event']).toBeUndefined();
      });

      it('prompts for a forwarded event and links the report to it, keeping only type and id', async () => {
        const errors = sentryErrors();
        const { S, capture } = pipeline(unhandledOnly(errors));
        const { ops, sink } = client(S, true, { promptOnError: errors });
        await ops.start();
        const crash: SentryEventLike & { message: string } = { ...thrown('crash-7'), message: 'secret user text' };
        const copy = structuredClone(crash);
        expect(capture(crash)).toBe(crash);
        expect(crash).toEqual(copy);
        capture(handled('evt-later-dropped'));
        await tick();
        expect(ops.feedback.prompt$.get()).toMatchObject({ trigger: 'error', errorName: 'TypeError', eventId: 'crash-7', source: 'sentry' });
        await ops.feedback.submit({ message: 'It crashed' });
        const context = sink.reports[0]?.context ?? {};
        expect(context).toMatchObject({ 'error.name': 'TypeError', 'sentry.event': 'crash-7' });
        expect(JSON.stringify(sink.reports[0])).not.toContain('secret user text');
        expect(errors.lastEventId()).toBe('crash-7');
      });

      it('links the last forwarded error even without a prompt, and ignores non-errors and null', () => {
        const errors = sentryErrors();
        errors.forward(null);
        errors.forward(undefined);
        errors.forward({ type: 'transaction', event_id: 't' });
        errors.forward({ level: 'info', event_id: 'm' });
        expect(errors.lastEventId()).toBeUndefined();
        errors.forward(thrown('crash-1'));
        expect(errors.lastEventId()).toBe('crash-1');
      });

      it('links forwarded errors when the manifest leaves onError off', async () => {
        const errors = sentryErrors();
        const { S, capture } = pipeline(unhandledOnly(errors));
        const { ops } = client(S, false, { promptOnError: errors });
        await ops.start();
        capture(thrown('crash-2'));
        await tick();
        expect(ops.feedback.prompt$.get()).toBeNull();
        expect((await ops.feedback.preview({ message: 'x' })).context['sentry.event']).toBe('crash-2');
      });

      it('never throws into beforeSend, and one failing listener does not stop the others', async () => {
        const errors = sentryErrors();
        const seen: string[] = [];
        errors.onError(() => {
          throw new Error('ui broke');
        });
        errors.onError((e) => void seen.push(e.eventId ?? ''));
        expect(() => errors.forward(thrown('crash-3'))).not.toThrow();
        await tick();
        expect(seen).toEqual(['crash-3']);
      });

      it('links a handled error but prompts only for an unhandled one, unless prompt is all', async () => {
        const errors = sentryErrors();
        const { ops } = client({ setTag: () => {} }, true, { promptOnError: errors });
        await ops.start();
        errors.forward(handled('evt-503'));
        await tick();
        expect(ops.feedback.prompt$.get()).toBeNull();
        expect(errors.lastEventId()).toBe('evt-503');
        const all = sentryErrors({ prompt: 'all' });
        const second = client({ setTag: () => {} }, true, { promptOnError: all }).ops;
        await second.start();
        all.forward(handled('evt-504'));
        await tick();
        expect(second.feedback.prompt$.get()).toMatchObject({ trigger: 'error', eventId: 'evt-504' });
      });

      it('wraps beforeSend: forwards what it keeps, sync or async, and nothing it drops', async () => {
        const errors = sentryErrors();
        const ids: string[] = [];
        errors.onError((e) => void ids.push(e.eventId ?? ''));
        const keep = errors.beforeSend((e: SentryEventLike) => e);
        const drop = errors.beforeSend((): SentryEventLike | null => null);
        const later = errors.beforeSend(async (e: SentryEventLike) => e);
        const plain = errors.beforeSend<SentryEventLike, unknown>();
        const crash = thrown('crash-8');
        expect(keep(crash, {})).toBe(crash);
        expect(drop(thrown('crash-9'), {})).toBeNull();
        await expect(later(thrown('crash-10'), {})).resolves.toMatchObject({ event_id: 'crash-10' });
        expect(plain(thrown('crash-11'), {})).toMatchObject({ event_id: 'crash-11' });
        await tick();
        expect(ids.sort()).toEqual(['crash-10', 'crash-11', 'crash-8']);
        expect(isUnhandledEvent(crash)).toBe(true);
        expect(isUnhandledEvent(handled('h'))).toBe(false);
        expect(isUnhandledEvent({ level: 'error' })).toBe(false);
      });
    });
  });
});
