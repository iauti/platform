/**
 * Every scenario case, three ways: the expectation (from spec/conformance or written here), the
 * pure evaluator, and the whole runtime built exactly as the app builds it (memoryPlatform in
 * place of reactNativePlatform). All three must agree, so what the harness shows is the spec.
 */
import { definePlugin, memoryPlatform, type Attachment } from '@iauti/platform';
import { describe, expect, it } from 'vitest';
import { buildClient, createSession, type Env } from '../src/client';
import { SCENARIOS } from '../src/scenarios/catalogue';
import { compareUpdate, evaluateCase } from '../src/scenarios/expected';
import { describeStep, runStep } from '../src/steps';
import type { Case, Scenario } from '../src/scenarios/types';

const env: Env = {
  platform: (info, storage, openUrl) => memoryPlatform(info, { storage, openUrl }),
  review: (module) =>
    definePlugin({
      name: 'review',
      provides: { reviewPresenter: { name: 'review', isAvailable: module.isAvailableAsync, request: module.requestReview } },
    }),
};
const screenshot: Attachment = { filename: 'screen.jpg', contentType: 'image/jpeg', data: 'aGVsbG8=', bytes: 5 };

async function started(scenario: Scenario, c: Case) {
  const session = createSession(scenario, c);
  const ops = buildClient(session, env);
  await ops.start();
  await ops.updates.check();
  return { session, ops };
}

describe('catalogue', () => {
  it('has unique ids and an expectation in every case', () => {
    const ids = SCENARIOS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const s of SCENARIOS) {
      const caseIds = s.cases.map((c) => c.id);
      expect(new Set(caseIds).size, s.id).toBe(caseIds.length);
      for (const c of s.cases) if (s.id !== 'markdown-spec') expect(Object.keys(c.expect).length, `${s.id}/${c.id}`).toBeGreaterThan(0);
    }
  });
});

for (const scenario of SCENARIOS)
  describe(scenario.id, () => {
    for (const c of scenario.cases)
      it(`${c.label} (${c.source})`, async () => {
        const pure = evaluateCase(c);
        const { session, ops } = await started(scenario, c);
        const e = c.expect;

        if (e.update) {
          expect(compareUpdate(e.update, pure.update).filter((r) => !r.ok), 'expectation vs evaluator').toEqual([]);
          expect(compareUpdate(e.update, ops.updates.get()).filter((r) => !r.ok), 'expectation vs runtime').toEqual([]);
        }
        if (e.title !== undefined) {
          expect(pure.title).toBe(e.title);
          expect(ops.updates.text()?.title ?? null).toBe(e.title);
        }
        if (e.notices) {
          expect(pure.notices).toEqual(e.notices);
          expect(ops.notices.get().map((n) => n.id)).toEqual(e.notices);
        }
        if (e.feedback?.config) {
          expect(pure.feedback).toMatchObject(e.feedback.config);
          expect(ops.feedback.config$.get()).toMatchObject(e.feedback.config);
        }
        if (e.review) {
          const [first] = e.review.results;
          expect(pure.review(e.review.moment)).toBe(e.review.spec ?? first);
          if (e.review.spec) expect(ops.updates.get().blocking).toBe(true);
          const got = [];
          for (const _ of e.review.results) got.push((await ops.review.moment(e.review.moment)).reason);
          expect(got).toEqual(e.review.results);
          expect(session.review.shown$.get()).toBe(got.filter((r) => r === 'ok').length);
        }
        for (const [i, step] of (e.feedback?.steps ?? []).entries()) {
          const result = await runStep(ops, session, step, async () => screenshot);
          expect(result, `step ${i + 1}: ${describeStep(step)}`).toMatchObject({ ok: true });
        }
        if (e.threads) {
          await ops.feedback.refreshThreads();
          const threads = ops.feedback.threads$.get();
          expect(threads).toHaveLength(e.threads.count);
          expect(threads[0]?.unread).toBe(e.threads.unread);
          await ops.feedback.markRead(threads[0]!.token);
          await ops.feedback.refreshThreads();
          expect(ops.feedback.threads$.get()[0]?.unread).toBe(0);
          expect(await ops.feedback.reply(threads[0]!.token, 'Thanks!')).toBe(true);
          expect((await ops.feedback.messages(threads[0]!.token)).map((m) => m.from)).toEqual(['user', 'team', 'user']);
        }
      });
  });

describe('dismissal memory', () => {
  const s = SCENARIOS.find((x) => x.id === 'dismiss-per-key')!;
  it('keeps a dismissal per prompt key across restarts and new text', async () => {
    const [v1, v2, required] = s.cases as [Case, Case, Case];
    let session = createSession(s, v1);
    let ops = buildClient(session, env);
    await ops.start();
    expect(ops.updates.get().visible).toBe(true);
    await ops.updates.dismiss();
    expect(ops.updates.get()).toMatchObject({ visible: false, dismissed: true });
    // Relaunch: same storage.
    ops = buildClient(session, env);
    await ops.start();
    expect(ops.updates.get()).toMatchObject({ visible: false, dismissed: true });
    // New text for the same target: a new key, so it shows again.
    session = createSession(s, v2, session);
    ops = buildClient(session, env);
    await ops.start();
    expect(ops.updates.get()).toMatchObject({ visible: true, dismissed: false });
    // Back to the first text: still dismissed.
    session = createSession(s, v1, session);
    ops = buildClient(session, env);
    await ops.start();
    expect(ops.updates.get().dismissed).toBe(true);
    // Required ignores dismissals.
    session = createSession(s, required, session);
    ops = buildClient(session, env);
    await ops.start();
    expect(ops.updates.get()).toMatchObject({ outcome: 'required', visible: true, dismissed: false });
  });
});

describe('freshest text first', () => {
  const s = SCENARIOS.find((x) => x.id === 'freshest-text')!;
  it('holds a recommended prompt until the load settles, shows a cached required at once', async () => {
    const [recommended, required] = s.cases as [Case, Case];
    const a = buildClient(createSession(s, recommended), env);
    const startA = a.start();
    await new Promise((r) => setTimeout(r, 50));
    expect(a.updates.get()).toMatchObject({ outcome: 'recommended', visible: false, settled: false });
    expect(a.updates.text()?.title).toBe('Update to 2.0 (old text)');
    await startA;
    expect(a.updates.get()).toMatchObject({ visible: true, settled: true });
    expect(a.updates.text()?.title).toBe('Update to 2.0 with offline export');

    const b = buildClient(createSession(s, required), env);
    const startB = b.start();
    await new Promise((r) => setTimeout(r, 50));
    expect(b.updates.get()).toMatchObject({ outcome: 'required', visible: true, settled: false });
    await startB;
  });
});
