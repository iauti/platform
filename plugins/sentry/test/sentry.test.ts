import { describe, expect, it } from 'vitest';
import { bundledConfig, createPlatform, feedback, memoryPlatform, memorySink, updates } from '@iauti/platform';
import { capturedError, sentry, type SentryEventLike, type SentryLike } from '../src';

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
    const client = (S: SentryLike, onError: boolean, options = { promptOnError: true }) => {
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
      const event: SentryEventLike = { event_id: 'evt-42', level: 'error', exception: { values: [{ type: 'Inner' }, { type: 'TypeError' }] } };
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
  });
});
