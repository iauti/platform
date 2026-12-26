/** Runs every case in spec/conformance against the TypeScript implementation. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  parseText,
  textToPlain,
  compareVersions,
  evaluateNotices,
  evaluateReview,
  evaluateUpdate,
  fnv1a32,
  updatePromptKey,
  parseManifest,
  pickText,
  resolveFeedbackConfig,
  rolloutBucket,
  sha256Hex,
  presenceSnapshot,
  presenceKey,
  checkInDue,
  updateFromNotification,
  openUpdateFromNotification,
} from '../src';

const dir = join(import.meta.dirname, '../../../spec/conformance');
// oxlint-disable-next-line typescript/no-explicit-any
const load = (name: string): any => JSON.parse(readFileSync(join(dir, name), 'utf8'));

describe('versions', () => {
  for (const c of load('versions.json').cases)
    it(`${c.a} vs ${c.b}`, () => expect(compareVersions(c.a, c.b)).toBe(c.cmp));
});

describe('hash', () => {
  const data = load('hash.json');
  for (const c of data.fnv1a32)
    it(`fnv1a32 ${JSON.stringify(c.input)}`, () => {
      expect(fnv1a32(c.input)).toBe(c.fnv1a32);
      const [key, ...rest] = String(c.input).split(':');
      if (rest.length) expect(rolloutBucket(key ?? '', rest.join(':'))).toBe(c.bucket);
    });
  for (const c of data.sha256)
    it(`sha256 ${JSON.stringify(c.input).slice(0, 20)}`, () => expect(sha256Hex(c.input)).toBe(c.sha256));
});

describe('manifest', () => {
  for (const c of load('manifest.json').cases)
    it(c.name, () => {
      const m = parseManifest(c.input);
      if (c.expect === null) expect(m).toBeNull();
      else {
        expect(m?.rules).toHaveLength(c.expect.rules);
        expect(m?.notices).toHaveLength(c.expect.notices);
        if ('moments' in c.expect) expect(m?.review?.moments ?? []).toHaveLength(c.expect.moments);
      }
    });
});

describe('update', () => {
  for (const c of load('update.json').cases)
    it(c.name, () => {
      const input = 'storeVersion' in c ? { storeVersion: c.storeVersion } : {};
      const result = evaluateUpdate(parseManifest(c.manifest), c.context, c.facts ?? {}, input);
      for (const [key, value] of Object.entries(c.expect)) {
        if (value === null) expect(result).not.toHaveProperty(key);
        else expect((result as unknown as Record<string, unknown>)[key]).toEqual(value);
      }
    });
});

describe('prompt', () => {
  for (const c of load('prompt.json').cases)
    it(c.name, () => {
      const result = evaluateUpdate(parseManifest(c.manifest), c.context, {});
      expect(result.outcome).toBe(c.expect.outcome);
      expect(updatePromptKey(result) ?? null).toBe(c.expect.promptKey);
    });
});

describe('notices', () => {
  for (const c of load('notices.json').cases)
    it(c.name, () =>
      expect(
        evaluateNotices(parseManifest(c.manifest), c.context, c.facts ?? {}, c.dismissed).map((n) => n.id),
      ).toEqual(c.expect),
    );
});

describe('review', () => {
  for (const c of load('review.json').cases)
    it(c.name, () =>
      expect(evaluateReview(parseManifest(c.manifest), c.context, c.facts ?? {}, c.moment, c.history)).toEqual(
        c.expect,
      ),
    );
});

describe('feedback config', () => {
  for (const c of load('feedback.json').cases)
    it(c.name, () => expect(resolveFeedbackConfig(parseManifest(c.manifest), c.context)).toMatchObject(c.expect));
});

describe('text', () => {
  for (const c of load('text.json').cases)
    it(`${c.locale}`, () => expect(pickText(c.text, c.locale ?? undefined)?.title).toBe(c.expect));
});

describe('markdown', () => {
  for (const c of load('markdown.json').cases) it(c.name, () => expect(parseText(c.input)).toEqual(c.expect));
  it('reads as plain text', () =>
    expect(textToPlain(parseText('**Hi** [there](https://x.y)\n\n- a\n- b\n\n2. c'))).toBe('Hi there\n\n• a\n• b\n\n2. c'));
});

describe('presence snapshot', () => {
  for (const c of load('presence.json').snapshot)
    it(c.name, () => {
      const i = c.input;
      const snap = presenceSnapshot({ ...i, firstSeenAt: Date.parse(i.firstSeenAt), now: Date.parse(i.now) });
      const norm = (s: Record<string, unknown>) => ({
        ...s,
        firstSeenAt: Date.parse(s.firstSeenAt as string),
        at: Date.parse(s.at as string),
      });
      expect(norm(snap as never)).toEqual(norm(c.expect));
    });
});

describe('presence due', () => {
  for (const c of load('presence.json').due)
    it(c.name, () => {
      const now = 1_800_000_000_000;
      const last = c.previous ? { key: presenceKey(c.previous), at: now - c.elapsedSeconds * 1000 } : null;
      expect(checkInDue(last, presenceKey(c.current), now, c.intervalSeconds * 1000, c.force)).toBe(c.expect);
    });
});

describe('push notifications', () => {
  for (const c of load('push.json').notification)
    it(c.name, () => expect(updateFromNotification(c.payload)).toEqual(c.expect));
  it('a tap opens the store link, or the fallback', async () => {
    const opened: string[] = [];
    const open = (url: string) => void opened.push(url);
    expect(await openUpdateFromNotification({ iauti: { type: 'update', storeUrl: 'https://s/1' } }, open)).toBe(true);
    expect(await openUpdateFromNotification({ iauti: { type: 'update' } }, open, 'https://s/fallback')).toBe(true);
    expect(await openUpdateFromNotification({ iauti: { type: 'update' } }, open)).toBe(true);
    expect(await openUpdateFromNotification({ other: 1 }, open, 'https://s/fallback')).toBe(false);
    expect(opened).toEqual(['https://s/1', 'https://s/fallback']);
  });
});
