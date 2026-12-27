/** What a harness scenario is: fixed manifests and device facts, and the outcome the spec expects. */
import type { Facts, FeedbackConfig, Manifest, Outcome, ReviewReason, UpdateReason } from '@iauti/platform';

export type Group =
  | 'update'
  | 'targeting'
  | 'notices'
  | 'text'
  | 'review'
  | 'feedback'
  | 'threads'
  | 'dismissal'
  | 'locale'
  | 'appearance';

export const GROUPS: { id: Group; title: string }[] = [
  { id: 'update', title: 'Update outcomes' },
  { id: 'targeting', title: 'Targeting' },
  { id: 'notices', title: 'Notices' },
  { id: 'text', title: 'Formatted text' },
  { id: 'review', title: 'Review moments' },
  { id: 'feedback', title: 'Feedback' },
  { id: 'threads', title: 'Reply threads' },
  { id: 'dismissal', title: 'Dismissals and freshness' },
  { id: 'locale', title: 'Locales' },
  { id: 'appearance', title: 'Appearance' },
];

/** The device the SDK sees (spec §2). Missing keys are absent on the device, not defaulted. */
export interface Device {
  platform: string;
  version: string;
  build?: number;
  osVersion?: string;
  region?: string;
  locale?: string;
  installSource?: string;
}

/** How the fake feedback endpoint answers (webhookSink over a fake fetch). */
export type TransportMode = 'ok' | 'offline' | '429' | '413' | '415';

/** Keys present must equal the result; `null` means the key is absent (as in spec/conformance). */
export interface UpdateExpect {
  outcome: Outcome;
  reason?: UpdateReason;
  ruleId?: string | null;
  target?: string | null;
  storeUrl?: string | null;
  format?: 'plain' | 'markdown' | null;
}

export type ReviewResult = ReviewReason | 'update_pending' | 'unavailable';

export type SubmitStatus =
  | 'sent'
  | 'queued'
  | 'failed'
  | 'invalid:empty'
  | 'invalid:too_long'
  | 'invalid:invalid_email'
  | 'invalid:email_required'
  | 'invalid:disabled';

export interface FeedbackStep {
  /** What the user does before this check. */
  draft?: { message: string; email?: string; kind?: 'bug' | 'idea' | 'question' | 'praise'; screenshot?: boolean };
  /** Switch the fake endpoint first. */
  transport?: TransportMode;
  /** Move the clock first (the offline queue backs off). */
  advanceMinutes?: number;
  /** Retry the queue instead of submitting. */
  flush?: boolean;
  /** The user declines the prompt first (`dismissPrompt`). */
  dismiss?: boolean;
  /** An error happens first (`feedback.reportError`). Its message must never reach a report. */
  error?: { name: string; message: string; eventId?: string };
  expect: {
    status?: SubmitStatus;
    pending: number;
    requests?: number;
    /** What `reportError` returned. */
    raised?: boolean;
    /** The prompt up after the step (`null`: none). */
    prompt?: 'error' | 'shake' | null;
    /** Keys of the last report's context the endpoint received; `null` means absent. */
    context?: Record<string, string | null>;
  };
}

export interface Expect {
  update?: UpdateExpect;
  /** Active notice ids, in order. */
  notices?: string[];
  /**
   * Results of calling the moment repeatedly, in order. `spec` is the §8 evaluator's answer when
   * the runtime answers differently first (`update_pending`: a blocking update suppresses review).
   */
  review?: { moment: string; results: ReviewResult[]; spec?: ReviewResult };
  feedback?: { config?: Partial<FeedbackConfig>; steps?: FeedbackStep[] };
  /** The update message title the device locale picks (spec §10). */
  title?: string | null;
  /** After the report is sent: the thread the fake ThreadSource opens, and its unread replies. */
  threads?: { count: number; unread: number };
}

export interface Case {
  id: string;
  label: string;
  /** Where the expectation comes from: `spec/conformance/<file> › <case>`, or `harness`. */
  source: string;
  manifest: Manifest | null;
  device: Device;
  /** Seeded as the install id (rollout buckets, allowlist hash). */
  installId: string;
  /** The clock the client runs on (window conditions, review days, report times). */
  now: string;
  facts?: Facts;
  /** Present: a fake StoreVersionSource answers this (`null` = lookup failed). */
  storeVersion?: string | null;
  /** Review history before this launch (`sessions` counts this launch). */
  history?: { sessions: number; firstSeenAt: string; prompts: { at: string; version: string }[] };
  dismissedNotices?: string[];
  transport?: TransportMode;
  /** The manifest cached by an earlier launch, and how long the config source takes this time. */
  cached?: Manifest;
  configDelayMs?: number;
  expect: Expect;
}

export type Surface = 'update' | 'notices' | 'review' | 'feedback' | 'threads' | 'markdown' | 'locale';

export interface Scenario {
  id: string;
  group: Group;
  title: string;
  summary: string;
  surfaces: Surface[];
  /** Switching cases keeps the device storage (dismissals survive), like a fresher manifest would. */
  keepStorage?: boolean;
  cases: Case[];
}
