import { describe, expect, it } from 'vitest';
import { bundledConfig, createAppOps, feedback, memoryPlatform, memorySink, updates } from '@appops/core';
import { sentry, type SentryLike } from '../src';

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
    const ops = createAppOps({ app: 'x', onError: () => {} })
      .use(memoryPlatform({ platform: 'ios', version: '1.0.0' }))
      .use(bundledConfig({ schemaVersion: 1, manifestVersion: 4, rules: [{ id: 'r1', outcome: 'notice' }] }))
      .use(sink)
      .use(sentry(S, { mirrorFeedback: true }))
      .with(updates())
      .with(feedback());
    await ops.start();
    expect(tags).toEqual({ 'appops.manifest': '4', 'appops.outcome': 'notice', 'appops.rule': 'r1' });
    const preview = await ops.feedback.preview({ message: 'crashed' });
    expect(preview.context['sentry.event']).toBe('evt-1');
    expect((await ops.feedback.submit({ message: 'crashed', attachments: [{ filename: 'a.jpg', contentType: 'image/jpeg', data: 'AQID' }] })).status).toBe('sent');
    expect(sink.reports).toHaveLength(1);
    expect(feedbacks[0]).toMatchObject({
      f: { message: '[bug] crashed', associatedEventId: 'evt-1', tags: { 'appops.rule': 'r1' } },
      h: { attachments: [{ filename: 'a.jpg', data: new Uint8Array([1, 2, 3]) }] },
    });
  });
});
