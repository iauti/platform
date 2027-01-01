/** The pure evaluators of spec §3, §6–§10. No IO, no clock: everything comes in as arguments. */
import { fnv1a32, inRollout } from './hash';
import {
  severity,
  type Condition,
  type FactCondition,
  type FeedbackKind,
  type FeedbackScreenshotMode,
  type FeedbackTrigger,
  type FeedbackTriggerAction,
  type Facts,
  type LocalizedText,
  type Manifest,
  type Notice,
  type NumberRange,
  type Outcome,
  type Rule,
  type TextFormat,
  type VersionRange,
} from './manifest';
import type { AppInfo } from './plugin';
import { compareVersions } from './version';

export interface EvalContext {
  platform: string;
  version: string;
  build?: number;
  osVersion?: string;
  region?: string;
  locale?: string;
  installSource?: string;
  installId?: string;
  installHash?: string;
  /** ISO 8601 or epoch milliseconds. */
  now: string | number;
}

/** Builds the context the evaluators read. */
export class EvalContextFactory {
  /** The running install: its app info, install id and hash, and the clock. */
  static of(info: AppInfo, installId: string | undefined, installHash: string | undefined, now: number): EvalContext {
    return {
      platform: info.platform,
      version: info.version,
      ...(info.build !== undefined ? { build: info.build } : {}),
      ...(info.osVersion ? { osVersion: info.osVersion } : {}),
      ...(info.region ? { region: info.region } : {}),
      ...(info.locale ? { locale: info.locale } : {}),
      ...(info.installSource ? { installSource: info.installSource } : {}),
      ...(installId ? { installId } : {}),
      ...(installHash ? { installHash } : {}),
      now,
    };
  }

  /** Before `start()`: no platform, so no rule's condition holds. */
  static notStarted(): EvalContext {
    return { platform: '', version: '0', now: 0 };
  }
}

const time = (value: string | number) => (typeof value === 'number' ? value : Date.parse(value));

function versionRange(value: string | undefined, range: VersionRange): boolean {
  if (value === undefined) return false;
  const cmp = (other: string) => compareVersions(value, other);
  if (range.eq !== undefined && cmp(range.eq) !== 0) return false;
  if (range.ne !== undefined && cmp(range.ne) === 0) return false;
  if (range.lt !== undefined && !(cmp(range.lt) < 0)) return false;
  if (range.lte !== undefined && !(cmp(range.lte) <= 0)) return false;
  if (range.gt !== undefined && !(cmp(range.gt) > 0)) return false;
  if (range.gte !== undefined && !(cmp(range.gte) >= 0)) return false;
  if (range.in !== undefined && !range.in.some((v) => cmp(v) === 0)) return false;
  return true;
}

function numberRange(value: number | undefined, range: NumberRange): boolean {
  if (value === undefined) return false;
  if (range.eq !== undefined && value !== range.eq) return false;
  if (range.ne !== undefined && value === range.ne) return false;
  if (range.lt !== undefined && !(value < range.lt)) return false;
  if (range.lte !== undefined && !(value <= range.lte)) return false;
  if (range.gt !== undefined && !(value > range.gt)) return false;
  if (range.gte !== undefined && !(value >= range.gte)) return false;
  if (range.in !== undefined && !range.in.includes(value)) return false;
  return true;
}

function factHolds(facts: Facts, c: FactCondition): boolean {
  const present = Object.prototype.hasOwnProperty.call(facts, c.fact) && facts[c.fact] !== undefined;
  const value = present ? facts[c.fact] : undefined;
  if (c.exists !== undefined && c.exists !== present) return false;
  if (!present) {
    // A missing fact matches only `exists: false` and `ne`.
    const keys = Object.keys(c).filter((k) => k !== 'fact');
    return keys.length > 0 && keys.every((k) => k === 'ne' || (k === 'exists' && c.exists === false));
  }
  if (c.eq !== undefined && value !== c.eq) return false;
  if (c.ne !== undefined && value === c.ne) return false;
  if (c.in !== undefined && !c.in.includes(value as never)) return false;
  const numeric = (op: 'lt' | 'lte' | 'gt' | 'gte', test: (a: number, b: number) => boolean) =>
    c[op] === undefined || (typeof value === 'number' && test(value, c[op] as number));
  return (
    numeric('lt', (a, b) => a < b) &&
    numeric('lte', (a, b) => a <= b) &&
    numeric('gt', (a, b) => a > b) &&
    numeric('gte', (a, b) => a >= b)
  );
}

/** Spec §3. `key` is the id the rollout bucket is keyed by. */
export function matches(
  when: Condition | undefined,
  ctx: EvalContext,
  facts: Facts,
  key: string,
): boolean {
  if (!when) return true;
  if (when.platform !== undefined) {
    const list = Array.isArray(when.platform) ? when.platform : [when.platform];
    if (!list.includes(ctx.platform)) return false;
  }
  if (when.version && !versionRange(ctx.version, when.version)) return false;
  if (when.os && !versionRange(ctx.osVersion, when.os)) return false;
  if (when.build && !numberRange(ctx.build, when.build)) return false;
  if (when.installSource && !(ctx.installSource && when.installSource.includes(ctx.installSource)))
    return false;
  if (when.region) {
    const region = ctx.region?.toUpperCase();
    if (!region || !when.region.some((r) => r.toUpperCase() === region)) return false;
  }
  if (when.rollout !== undefined && !inRollout(key, ctx.installId, when.rollout)) return false;
  if (when.installAllowlist) {
    const hash = ctx.installHash?.toLowerCase();
    if (!hash || !when.installAllowlist.some((h) => h.toLowerCase() === hash)) return false;
  }
  if (when.window) {
    const now = time(ctx.now);
    if (when.window.from !== undefined && now < time(when.window.from)) return false;
    if (when.window.until !== undefined && !(now < time(when.window.until))) return false;
  }
  if (when.facts && !when.facts.every((c) => factHolds(facts, c))) return false;
  return true;
}

export type UpdateReason =
  | 'exempt'
  | 'rule'
  | 'below_minimum'
  | 'below_latest'
  | 'up_to_date'
  | 'os_unsupported'
  | 'store_not_ready'
  | 'no_platform'
  | 'no_manifest';

export interface UpdateResult {
  outcome: Outcome;
  reason: UpdateReason;
  ruleId?: string;
  target?: string;
  storeUrl?: string;
  url?: string;
  message?: LocalizedText;
  /** How to show `message`: set whenever `message` is (spec §10). */
  format?: TextFormat;
  /** An https URL for the update screen's image (spec §6.0). */
  image?: string;
}

/** Builds every `UpdateResult` the evaluator returns (spec §6), one method per meaning. */
export class UpdateResultFactory {
  /** Nothing to show, and why. Carries the platform's store link when it has one. */
  static none(reason: UpdateReason, storeUrl?: string): UpdateResult {
    return { outcome: 'none', reason, ...(storeUrl ? { storeUrl } : {}) };
  }

  /** No manifest yet (not started, or none cached or loaded). */
  static noManifest(): UpdateResult {
    return UpdateResultFactory.none('no_manifest');
  }

  /** `rule` matched: its outcome, before the target, text and link are filled in. */
  static matchedRule(rule: Pick<Rule, 'id' | 'outcome'>, storeUrl?: string): UpdateResult {
    return { outcome: rule.outcome, reason: 'rule', ruleId: rule.id, ...(storeUrl ? { storeUrl } : {}) };
  }

  /** No rule matched and the version is below the platform's minimum. */
  static belowMinimum(storeUrl?: string): UpdateResult {
    return { outcome: 'required', reason: 'below_minimum', ...(storeUrl ? { storeUrl } : {}) };
  }

  /** No rule matched and the version is below the platform's latest. */
  static belowLatest(storeUrl?: string): UpdateResult {
    return { outcome: 'recommended', reason: 'below_latest', ...(storeUrl ? { storeUrl } : {}) };
  }

  /**
   * The floor: a rule's softer outcome raised to `required` because the version is below the
   * minimum. Keeps the rule's target, text and link, drops its id.
   */
  static floored(result: UpdateResult): UpdateResult {
    const { ruleId: _ruleId, ...rest } = result;
    return { ...rest, outcome: 'required', reason: 'below_minimum' };
  }
}

export interface UpdateInput {
  /** The version the store serves now, when a StoreVersionSource looked it up. */
  storeVersion?: string | null;
}

/** Spec §6. */
export function evaluateUpdate(
  manifest: Manifest | null,
  ctx: EvalContext,
  facts: Facts = {},
  input: UpdateInput = {},
): UpdateResult {
  if (!manifest) return UpdateResultFactory.noManifest();
  const p = manifest.platforms?.[ctx.platform];
  const cmp = (other: string) => compareVersions(ctx.version, other);
  const storeUrl = p?.storeUrl;

  if (p?.exempt?.some((v) => cmp(v) === 0)) return UpdateResultFactory.none('exempt', storeUrl);

  let result: UpdateResult;
  const rule = (manifest.rules ?? []).find((r) => matches(r.when, ctx, facts, r.id));
  if (rule) {
    result = UpdateResultFactory.matchedRule(rule, storeUrl);
    const target = rule.target ?? p?.latest;
    if (target) result.target = target;
    const message = rule.message ?? p?.message;
    if (message) {
      result.message = message;
      result.format = formatOf(rule.message ? rule : p);
    }
    if (rule.url) result.url = rule.url;
    const image = imageOf(rule) ?? imageOf(p);
    if (image) result.image = image;
  } else {
    if (!p) return UpdateResultFactory.none('no_platform');
    if (p.minimum && cmp(p.minimum) < 0) result = UpdateResultFactory.belowMinimum(storeUrl);
    else if (p.latest && cmp(p.latest) < 0 && !p.skip?.some((v) => cmp(v) === 0))
      result = UpdateResultFactory.belowLatest(storeUrl);
    else result = UpdateResultFactory.none('up_to_date', storeUrl);
    const target = p.latest ?? p.minimum;
    if (target) result.target = target;
    if (p.message && result.outcome !== 'none') {
      result.message = p.message;
      result.format = formatOf(p);
    }
    const image = imageOf(p);
    if (image && result.outcome !== 'none') result.image = image;
  }

  // Floor: the minimum version is a hard line no rule can soften.
  if (
    result.reason === 'rule' &&
    p?.minimum &&
    cmp(p.minimum) < 0 &&
    severity(result.outcome) < severity('required')
  ) {
    result = UpdateResultFactory.floored(result);
    if (!result.target) result.target = p.latest ?? p.minimum;
  }

  if (result.outcome === 'required' || result.outcome === 'recommended') {
    if (result.target && cmp(result.target) >= 0) return UpdateResultFactory.none('up_to_date', storeUrl);
    if (p?.minOs && ctx.osVersion && compareVersions(ctx.osVersion, p.minOs) < 0)
      return UpdateResultFactory.none('os_unsupported', storeUrl);
    if (
      result.target &&
      typeof input.storeVersion === 'string' &&
      compareVersions(input.storeVersion, result.target) < 0
    )
      return UpdateResultFactory.none('store_not_ready', storeUrl);
  }
  return result;
}

/** Spec §6: only an `https://` URL counts as an image; anything else is left out. */
export function imageOf(item: { image?: unknown } | undefined | null): string | undefined {
  const v = item?.image;
  return typeof v === 'string' && /^https:\/\/\S+$/i.test(v) ? v : undefined;
}

/** Spec §10: anything but `markdown` reads as `plain`, so an unknown future value stays safe. */
export function formatOf(item: { format?: unknown } | undefined | null): TextFormat {
  return item?.format === 'markdown' ? 'markdown' : 'plain';
}

/** Spec §7. */
export function evaluateNotices(
  manifest: Manifest | null,
  ctx: EvalContext,
  facts: Facts = {},
  dismissed: readonly string[] = [],
): Notice[] {
  return (manifest?.notices ?? []).filter(
    (n) => !dismissed.includes(n.id) && matches(n.when, ctx, facts, n.id),
  );
}

/** One review prompt the store was asked to show. */
export interface ReviewPromptRecord {
  at: string | number;
  version: string;
}

/** Builds the review prompt records kept on the device. */
export class ReviewPromptRecordFactory {
  /** The store was asked to show its review prompt at `at`, in app version `version`. */
  static shown(at: number, version: string): ReviewPromptRecord {
    return { at, version };
  }
}

export interface ReviewHistory {
  sessions: number;
  /** ISO 8601 or epoch ms of the first launch the SDK saw. */
  firstSeenAt: string | number;
  prompts: ReviewPromptRecord[];
}
export type ReviewReason =
  | 'disabled'
  | 'unknown_moment'
  | 'condition'
  | 'min_sessions'
  | 'min_days'
  | 'once_per_version'
  | 'cooldown'
  | 'yearly_cap'
  | 'ok';

/** Whether a review moment may show the store prompt (spec §8), and why. */
export interface ReviewDecision {
  show: boolean;
  reason: ReviewReason;
}

export class ReviewDecisionFactory {
  /** Every check passed: ask the store for its prompt. */
  static show(): ReviewDecision {
    return { show: true, reason: 'ok' };
  }

  /** A check failed: `reason` says which. */
  static declined(reason: ReviewReason): ReviewDecision {
    return { show: false, reason };
  }
}

const DAY = 86_400_000;

/** Spec §8. */
export function evaluateReview(
  manifest: Manifest | null,
  ctx: EvalContext,
  facts: Facts,
  momentId: string,
  history: ReviewHistory,
): ReviewDecision {
  const no = ReviewDecisionFactory.declined;
  const review = manifest?.review;
  if (!review || review.enabled === false) return no('disabled');
  const moment = review.moments?.find((m) => m.id === momentId);
  if (!moment) return no('unknown_moment');
  if (!matches(moment.when, ctx, facts, moment.id)) return no('condition');
  if (history.sessions < (moment.minSessions ?? 0)) return no('min_sessions');
  const now = time(ctx.now);
  if ((now - time(history.firstSeenAt)) / DAY < (moment.minDaysSinceInstall ?? 0))
    return no('min_days');
  if (
    (moment.oncePerVersion ?? true) &&
    history.prompts.some((p) => compareVersions(p.version, ctx.version) === 0)
  )
    return no('once_per_version');
  const times = history.prompts.map((p) => time(p.at));
  const last = times.length ? Math.max(...times) : null;
  if (last !== null && (now - last) / DAY < (review.cooldownDays ?? 120)) return no('cooldown');
  if (times.filter((t) => now - t < 365 * DAY).length >= (review.maxPerYear ?? 3))
    return no('yearly_cap');
  return ReviewDecisionFactory.show();
}

/** How one trigger behaves, resolved from the manifest (spec §9.1). */
export interface FeedbackTriggerConfig {
  action: FeedbackTriggerAction;
  screenshot: FeedbackScreenshotMode;
  kind?: FeedbackKind;
  userCanDisable: boolean;
}

export interface FeedbackConfig {
  enabled: boolean;
  /** `triggers.shake.action` is not `off`. */
  shake: boolean;
  /** `triggers.error.action` is not `off`. */
  onError: boolean;
  screenshot: boolean;
  email: 'optional' | 'required' | 'hidden';
  kinds: FeedbackKind[];
  maxLength: number;
  triggers: Record<FeedbackTrigger, FeedbackTriggerConfig>;
}

export const FEEDBACK_TRIGGERS: readonly FeedbackTrigger[] = ['shake', 'error', 'screenshot'];
const TRIGGER_ACTIONS: readonly string[] = ['ask', 'form', 'off'];
const SCREENSHOT_MODES: readonly string[] = ['attach', 'offer', 'off'];
const KINDS: readonly string[] = ['bug', 'idea', 'question', 'praise'];

/**
 * Spec §9.1: a listed trigger is `ask` unless it says otherwise; an unlisted one (or one with an
 * unknown action) follows the legacy boolean. Screenshots off in the manifest turn every mode off.
 */
function resolveTrigger(raw: unknown, legacy: boolean | undefined, screenshots: boolean): FeedbackTriggerConfig {
  const t = typeof raw === 'object' && raw !== null && !Array.isArray(raw) ? (raw as Record<string, unknown>) : undefined;
  const listed = t !== undefined && (t.action === undefined || TRIGGER_ACTIONS.includes(t.action as string));
  const action: FeedbackTriggerAction = listed ? ((t.action as FeedbackTriggerAction | undefined) ?? 'ask') : legacy === true ? 'ask' : 'off';
  const mode = listed && SCREENSHOT_MODES.includes(t.screenshot as string) ? (t.screenshot as FeedbackScreenshotMode) : 'offer';
  const kind = listed && KINDS.includes(t.kind as string) ? (t.kind as FeedbackKind) : undefined;
  return {
    action,
    screenshot: screenshots ? mode : 'off',
    ...(kind ? { kind } : {}),
    userCanDisable: listed && t.userCanDisable === true,
  };
}

/** Spec §9. */
export function resolveFeedbackConfig(
  manifest: Manifest | null,
  ctx: EvalContext,
  facts: Facts = {},
): FeedbackConfig {
  const f = manifest?.feedback ?? {};
  const screenshot = f.screenshot ?? true;
  const raw = typeof f.triggers === 'object' && f.triggers !== null ? (f.triggers as Record<string, unknown>) : {};
  const triggers = {
    shake: resolveTrigger(raw.shake, f.shake, screenshot),
    error: resolveTrigger(raw.error, f.onError, screenshot),
    screenshot: resolveTrigger(raw.screenshot, undefined, screenshot),
  };
  return {
    enabled: (f.enabled ?? true) && matches(f.when, ctx, facts, 'feedback'),
    shake: triggers.shake.action !== 'off',
    onError: triggers.error.action !== 'off',
    screenshot,
    email: f.email ?? 'optional',
    kinds: f.kinds?.length ? f.kinds : ['bug', 'idea', 'question', 'praise'],
    maxLength: f.maxLength ?? 4000,
    triggers,
  };
}

/**
 * Spec §6.1: what identifies an update prompt. Same rule, target and text → same key, so a
 * dismissal sticks; new text for the same target → a new key, so the app may prompt again.
 * `undefined` for outcome `none`.
 */
export function updatePromptKey(result: UpdateResult): string | undefined {
  if (result.outcome === 'none') return undefined;
  let content = `${result.format ?? 'plain'}\n`;
  const message = result.message ?? {};
  for (const locale of Object.keys(message).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))) {
    const t = message[locale] ?? {};
    content += `${locale}\u001f${t.title ?? ''}\u001f${t.body ?? ''}\u001f${t.action ?? ''}\u001e`;
  }
  const hash = fnv1a32(content).toString(16).padStart(8, '0');
  return `${result.outcome}:${result.ruleId ?? ''}:${result.target ?? ''}:${hash}`;
}

/** Spec §10. */
export function pickText(
  text: LocalizedText | undefined,
  locale: string | undefined,
): { title?: string; body?: string; action?: string } | undefined {
  if (!text) return undefined;
  const keys = Object.keys(text);
  if (!keys.length) return undefined;
  const find = (wanted: string) => keys.find((k) => k.toLowerCase() === wanted.toLowerCase());
  const language = locale?.split(/[-_]/)[0];
  const key =
    (locale ? find(locale) : undefined) ??
    (language ? find(language) : undefined) ??
    find('en') ??
    keys[0];
  return key === undefined ? undefined : text[key];
}
