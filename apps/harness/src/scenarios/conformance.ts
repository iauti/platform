/**
 * Harness cases taken straight from spec/conformance: the manifest, the device and the expected
 * outcome are the spec's own, so the harness doubles as a visual conformance check.
 */
import type { Manifest } from '@iauti/platform';
import feedbackJson from '../../../../spec/conformance/feedback.json';
import markdownJson from '../../../../spec/conformance/markdown.json';
import noticesJson from '../../../../spec/conformance/notices.json';
import reviewJson from '../../../../spec/conformance/review.json';
import textJson from '../../../../spec/conformance/text.json';
import updateJson from '../../../../spec/conformance/update.json';
import type { Case, Device, Expect, ReviewResult, UpdateExpect } from './types';

interface SpecContext extends Device {
  now: string;
  installId?: string;
  installHash?: string;
}
interface SpecUpdateCase {
  name: string;
  manifest: Manifest | null;
  context: SpecContext;
  facts?: Record<string, string | number | boolean | null>;
  storeVersion?: string | null;
  expect: UpdateExpect;
}

/**
 * The runtime always has an install id. Cases written for "no install id" run with one that sits
 * outside every partial rollout in those manifests (`nudge-half` bucket 8466 ≥ 5000), so the
 * result is the spec's either way; the catalogue test checks each case.
 */
export const DEFAULT_INSTALL_ID = 'install-4';

const updateCases = (updateJson as unknown as { cases: SpecUpdateCase[] }).cases;

function contextDevice(c: SpecContext): Device {
  const { now: _now, installId: _id, installHash: _hash, ...device } = c;
  return device;
}

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

/** An update case from spec/conformance/update.json, by name. */
export function updateCase(name: string, extra: Partial<Case> = {}): Case {
  const c = updateCases.find((x) => x.name === name);
  if (!c) throw new Error(`No update conformance case "${name}"`);
  return {
    id: slug(name),
    label: name,
    source: `spec/conformance/update.json › ${name}`,
    manifest: c.manifest,
    device: contextDevice(c.context),
    installId: c.context.installId ?? DEFAULT_INSTALL_ID,
    now: c.context.now,
    ...(c.facts ? { facts: c.facts } : {}),
    ...('storeVersion' in c ? { storeVersion: c.storeVersion ?? null } : {}),
    expect: { update: c.expect },
    ...extra,
  };
}

interface SpecNoticeCase {
  name: string;
  manifest: Manifest | null;
  context: SpecContext;
  dismissed: string[];
  expect: string[];
}
export function noticeCases(): Case[] {
  return (noticesJson as unknown as { cases: SpecNoticeCase[] }).cases.map((c) => ({
    id: slug(c.name),
    label: c.name,
    source: `spec/conformance/notices.json › ${c.name}`,
    manifest: c.manifest,
    device: contextDevice(c.context),
    installId: c.context.installId ?? DEFAULT_INSTALL_ID,
    now: c.context.now,
    dismissedNotices: c.dismissed,
    expect: { notices: c.expect },
  }));
}

interface SpecReviewCase {
  name: string;
  manifest: Manifest | null;
  context: SpecContext;
  moment: string;
  history: { sessions: number; firstSeenAt: string; prompts: { at: string; version: string }[] };
  facts?: Record<string, string | number | boolean | null>;
  expect: { show: boolean; reason: ReviewResult };
}
/**
 * Review cases. `then` is what the harness adds after the spec's first answer: once the prompt
 * was shown, the same moment on the same version answers `once_per_version` (spec §8), or
 * `cooldown` for a moment with `oncePerVersion: false`. `runtime` names cases where the runtime
 * answers before §8 runs (`update_pending` when the device is below the manifest's minimum).
 */
export function reviewCases(
  then: Record<string, ReviewResult[]> = {},
  runtime: Record<string, ReviewResult> = {},
): Case[] {
  return (reviewJson as unknown as { cases: SpecReviewCase[] }).cases.map((c) => ({
    id: slug(c.name),
    label: c.name,
    source: `spec/conformance/review.json › ${c.name}`,
    manifest: c.manifest,
    device: contextDevice(c.context),
    installId: c.context.installId ?? DEFAULT_INSTALL_ID,
    now: c.context.now,
    ...(c.facts ? { facts: c.facts } : {}),
    history: c.history,
    expect: {
      review: {
        moment: c.moment,
        results: [runtime[c.name] ?? c.expect.reason, ...(then[c.name] ?? [])],
        ...(runtime[c.name] ? { spec: c.expect.reason } : {}),
      },
    } satisfies Expect,
  }));
}

interface SpecFeedbackCase {
  name: string;
  manifest: Manifest | null;
  context: SpecContext;
  facts?: Record<string, string | number | boolean | null>;
  expect: NonNullable<Expect['feedback']>['config'];
}
export function feedbackCases(): Case[] {
  return (feedbackJson as unknown as { cases: SpecFeedbackCase[] }).cases.map((c) => ({
    id: slug(c.name),
    label: c.name,
    source: `spec/conformance/feedback.json › ${c.name}`,
    manifest: c.manifest,
    device: contextDevice(c.context),
    installId: c.context.installId ?? DEFAULT_INSTALL_ID,
    now: c.context.now,
    ...(c.facts ? { facts: c.facts } : {}),
    transport: 'ok' as const,
    expect: {
      feedback: {
        config: c.expect,
        steps: [
          {
            draft: { message: 'Export does nothing' },
            expect: { status: c.expect?.enabled === false ? 'invalid:disabled' : 'sent', pending: 0 },
          },
        ],
      },
    },
  }));
}

export interface MarkdownCase {
  name: string;
  input: string;
  expect: unknown[];
}
export const markdownCases = (markdownJson as unknown as { cases: MarkdownCase[] }).cases;

export interface TextCase {
  text: Record<string, { title?: string }>;
  locale: string | null;
  expect: string;
}
export const textCases = (textJson as unknown as { cases: TextCase[] }).cases;
