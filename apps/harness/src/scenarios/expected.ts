/** Expected outcomes, the pure evaluator's answer, and how a result is compared and printed. */
import {
  evaluateNotices,
  evaluateReview,
  evaluateUpdate,
  parseManifest,
  pickText,
  resolveFeedbackConfig,
  rolloutBucket,
  sha256Hex,
  type EvalContext,
  type UpdateResult,
} from '@iauti/platform';
import type { Case, UpdateExpect } from './types';

/** The evaluator's context for a case, as the runtime builds it (spec §2). */
export function evalContext(c: Case, locale?: string): EvalContext {
  const d = c.device;
  const l = d.locale ?? locale;
  return {
    platform: d.platform,
    version: d.version,
    ...(d.build !== undefined ? { build: d.build } : {}),
    ...(d.osVersion ? { osVersion: d.osVersion } : {}),
    ...(d.region ? { region: d.region } : {}),
    ...(l ? { locale: l } : {}),
    ...(d.installSource ? { installSource: d.installSource } : {}),
    installId: c.installId,
    installHash: sha256Hex(c.installId),
    now: c.now,
  };
}

/** The pure evaluators' answers for a case: what the runtime must agree with. */
export function evaluateCase(c: Case, locale?: string) {
  const manifest = parseManifest(c.manifest);
  const ctx = evalContext(c, locale);
  const facts = c.facts ?? {};
  const update = evaluateUpdate(manifest, ctx, facts, 'storeVersion' in c ? { storeVersion: c.storeVersion ?? null } : {});
  return {
    update,
    notices: evaluateNotices(manifest, ctx, facts, c.dismissedNotices ?? []).map((n) => n.id),
    feedback: resolveFeedbackConfig(manifest, ctx, facts),
    review: (moment: string) =>
      evaluateReview(manifest, ctx, facts, moment, {
        sessions: c.history?.sessions ?? 1,
        firstSeenAt: c.history?.firstSeenAt ?? c.now,
        prompts: c.history?.prompts ?? [],
      }).reason,
    title: pickText(update.message, ctx.locale)?.title ?? null,
  };
}

export const UPDATE_KEYS = ['outcome', 'reason', 'ruleId', 'target', 'storeUrl', 'format'] as const;

/** One row per key the expectation names; `null` expects the key to be absent. */
export function compareUpdate(expect: UpdateExpect, actual: Partial<UpdateResult>) {
  return UPDATE_KEYS.filter((k) => k in expect).map((key) => {
    const want = expect[key] ?? null;
    const got = (actual[key] as string | undefined) ?? null;
    return { key, want, got, ok: want === got };
  });
}

export const sameList = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x, i) => x === b[i]);

/** Rollout buckets of every rule and notice with a rollout, for the case's install id (spec §5). */
export function buckets(c: Case): { id: string; rollout: number; bucket: number; inside: boolean }[] {
  const items = [...(c.manifest?.rules ?? []), ...(c.manifest?.notices ?? [])].filter((r) => r.when?.rollout !== undefined);
  return items.map((r) => {
    const rollout = r.when!.rollout!;
    const bucket = rolloutBucket(r.id, c.installId);
    return { id: r.id, rollout, bucket, inside: bucket < Math.round(rollout * 100) };
  });
}

export function describeDevice(c: Case, locale?: string): string {
  const d = c.device;
  const l = d.locale ?? locale;
  return [
    `${d.platform} ${d.version}${d.build !== undefined ? ` (${d.build})` : ''}`,
    d.osVersion ? `OS ${d.osVersion}` : 'no OS version',
    d.region ? `region ${d.region}` : 'no region',
    l ? `locale ${l}` : 'no locale',
    d.installSource ? `from ${d.installSource}` : 'no install source',
    `install ${c.installId}`,
    `now ${c.now}`,
    ...(c.facts ? [`facts ${JSON.stringify(c.facts)}`] : []),
    ...('storeVersion' in c ? [`store serves ${c.storeVersion ?? '— (lookup failed)'}`] : []),
  ].join(' · ');
}

/** A submit result as the harness prints it: `sent`, `queued`, `failed`, `invalid:<error>`. */
export function statusOf(result: { status: string; error?: string }): string {
  return result.status === 'invalid' ? `invalid:${result.error}` : result.status;
}
