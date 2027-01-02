/** Manifest v1 types and the lenient reader (spec §1). */

export type Outcome = 'none' | 'notice' | 'recommended' | 'required' | 'block';
export const OUTCOMES: readonly Outcome[] = ['none', 'notice', 'recommended', 'required', 'block'];
export const severity = (outcome: Outcome) => OUTCOMES.indexOf(outcome);

export type FactValue = string | number | boolean | null;
export type Facts = Record<string, FactValue>;

export interface VersionRange {
  eq?: string;
  ne?: string;
  lt?: string;
  lte?: string;
  gt?: string;
  gte?: string;
  in?: string[];
}
export interface NumberRange {
  eq?: number;
  ne?: number;
  lt?: number;
  lte?: number;
  gt?: number;
  gte?: number;
  in?: number[];
}
export interface FactCondition {
  fact: string;
  eq?: FactValue;
  ne?: FactValue;
  in?: FactValue[];
  lt?: number;
  lte?: number;
  gt?: number;
  gte?: number;
  exists?: boolean;
}
export interface Condition {
  platform?: string | string[];
  version?: VersionRange;
  os?: VersionRange;
  build?: NumberRange;
  installSource?: string[];
  region?: string[];
  rollout?: number;
  installAllowlist?: string[];
  window?: { from?: string; until?: string };
  facts?: FactCondition[];
}

/** A message's words in one language. */
export interface MessageText {
  title?: string;
  body?: string;
  action?: string;
}
/** A message per language (`en`, `de-AT`). */
export type LocalizedText = Record<string, MessageText>;
/**
 * How an app shows a message's `body` (spec §10). `plain`: as it is, so a native alert will do.
 * `markdown`: rendered, which needs the app's own dialog. Default `plain`.
 */
export type TextFormat = 'plain' | 'markdown';

export interface PlatformEntry {
  minimum?: string;
  latest?: string;
  minOs?: string;
  storeUrl?: string;
  skip?: string[];
  exempt?: string[];
  message?: LocalizedText;
  format?: TextFormat;
  /** An https URL shown above the update prompt's title (spec §6.0). */
  image?: string;
}
export interface Rule {
  id: string;
  when?: Condition;
  outcome: Outcome;
  target?: string;
  message?: LocalizedText;
  format?: TextFormat;
  /** An https URL shown above the update prompt's title (spec §6.0); wins over the platform's. */
  image?: string;
  url?: string;
}
export interface Notice {
  id: string;
  when?: Condition;
  style?: 'banner' | 'sheet';
  dismissible?: boolean;
  url?: string;
  text: LocalizedText;
  format?: TextFormat;
}
export type FeedbackKind = 'bug' | 'idea' | 'question' | 'praise';
/** What raises a feedback prompt (spec §9.1). */
export type FeedbackTrigger = 'shake' | 'error' | 'screenshot';
/** `ask`: raise a prompt the app asks about first; `form`: open the form straight away; `off`. */
export type FeedbackTriggerAction = 'ask' | 'form' | 'off';
/** `attach`: capture the screen when the trigger fires and pre-attach it; `offer`: the form offers one; `off`. */
export type FeedbackScreenshotMode = 'attach' | 'offer' | 'off';
export interface FeedbackTriggerSettings {
  /** Default `ask` when the trigger is listed. */
  action?: FeedbackTriggerAction;
  /** Default `offer`. */
  screenshot?: FeedbackScreenshotMode;
  /** The kind the form starts on. */
  kind?: FeedbackKind;
  /** The user may switch this trigger off on their device (`feedback.setTriggerEnabled`). Default false. */
  userCanDisable?: boolean;
}
export interface FeedbackSettings {
  enabled?: boolean;
  when?: Condition;
  /** Legacy: `true` is `triggers.shake = { action: 'ask' }`. */
  shake?: boolean;
  /** Legacy: `true` is `triggers.error = { action: 'ask' }` (`feedback.reportError`). */
  onError?: boolean;
  /** Per trigger; wins over `shake` / `onError`. */
  triggers?: Partial<Record<FeedbackTrigger, FeedbackTriggerSettings>>;
  screenshot?: boolean;
  email?: 'optional' | 'required' | 'hidden';
  kinds?: FeedbackKind[];
  maxLength?: number;
}
export interface ReviewMoment {
  id: string;
  when?: Condition;
  minSessions?: number;
  minDaysSinceInstall?: number;
  oncePerVersion?: boolean;
}
export interface ReviewSettings {
  enabled?: boolean;
  cooldownDays?: number;
  maxPerYear?: number;
  moments?: ReviewMoment[];
}
export interface Manifest {
  schemaVersion: 1;
  app?: string;
  manifestVersion?: number;
  publishedAt?: string;
  platforms?: Record<string, PlatformEntry>;
  rules?: Rule[];
  notices?: Notice[];
  feedback?: FeedbackSettings;
  review?: ReviewSettings;
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const isString = (v: unknown): v is string => typeof v === 'string';


const isStringArray = (v: unknown) => Array.isArray(v) && v.every(isString);
const isRange = (v: unknown, item: (x: unknown) => boolean) =>
  isObject(v) &&
  Object.entries(v).every(([k, x]) =>
    k === 'in' ? Array.isArray(x) && x.every(item) : ['eq', 'ne', 'lt', 'lte', 'gt', 'gte'].includes(k) ? item(x) : true,
  );
const isFactValue = (v: unknown) =>
  v === null || typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean';

/**
 * A `when` with a known key of the wrong type is malformed (spec §1): the whole rule, notice or
 * moment is dropped. Treating it as "no condition" would match everyone — a block for all users.
 */
export function isValidCondition(when: unknown): boolean {
  if (when === undefined) return true;
  if (!isObject(when)) return false;
  const w = when;
  if (w.platform !== undefined && !isString(w.platform) && !isStringArray(w.platform)) return false;
  if (w.version !== undefined && !isRange(w.version, isString)) return false;
  if (w.os !== undefined && !isRange(w.os, isString)) return false;
  if (w.build !== undefined && !isRange(w.build, (x) => typeof x === 'number')) return false;
  for (const key of ['installSource', 'region', 'installAllowlist'] as const)
    if (w[key] !== undefined && !isStringArray(w[key])) return false;
  if (w.rollout !== undefined && typeof w.rollout !== 'number') return false;
  if (
    w.window !== undefined &&
    !(isObject(w.window) && [w.window.from, w.window.until].every((x) => x === undefined || isString(x)))
  )
    return false;
  if (
    w.facts !== undefined &&
    !(
      Array.isArray(w.facts) &&
      w.facts.every(
        (f) =>
          isObject(f) &&
          isString(f.fact) &&
          ['eq', 'ne'].every((k) => f[k] === undefined || isFactValue(f[k])) &&
          (f.in === undefined || (Array.isArray(f.in) && f.in.every(isFactValue))) &&
          ['lt', 'lte', 'gt', 'gte'].every((k) => f[k] === undefined || typeof f[k] === 'number') &&
          (f.exists === undefined || typeof f.exists === 'boolean'),
      )
    )
  )
    return false;
  return true;
}

/**
 * Lenient read: `null` when this is not a v1 manifest; otherwise a manifest with malformed rules
 * and notices dropped (spec §1). Accepts a JSON string or a parsed value.
 */
export function parseManifest(input: unknown): Manifest | null {
  let value = input;
  if (isString(value)) {
    try {
      value = JSON.parse(value);
    } catch {
      return null;
    }
  }
  if (!isObject(value) || value.schemaVersion !== 1) return null;
  const manifest: Manifest = { ...(value as object), schemaVersion: 1 } as Manifest;
  manifest.platforms = isObject(value.platforms)
    ? (Object.fromEntries(
        Object.entries(value.platforms).filter(([, p]) => isObject(p)),
      ) as Record<string, PlatformEntry>)
    : {};
  manifest.rules = Array.isArray(value.rules)
    ? (value.rules.filter(
        (r) =>
          isObject(r) &&
          isString(r.id) &&
          r.id.length > 0 &&
          OUTCOMES.includes(r.outcome as Outcome) &&
          isValidCondition(r.when),
      ) as Rule[])
    : [];
  manifest.notices = Array.isArray(value.notices)
    ? (value.notices.filter(
        (n) =>
          isObject(n) &&
          isString(n.id) &&
          n.id.length > 0 &&
          isObject(n.text) &&
          isValidCondition(n.when),
      ) as Notice[])
    : [];
  if (!isObject(value.feedback)) delete manifest.feedback;
  // A broken feedback condition hides feedback rather than showing it to everyone.
  else if (!isValidCondition(value.feedback.when)) manifest.feedback = { ...manifest.feedback, enabled: false };
  if (!isObject(value.review)) delete manifest.review;
  else if (manifest.review)
    manifest.review = {
      ...manifest.review,
      moments: Array.isArray(value.review.moments)
        ? (value.review.moments.filter((m) => isObject(m) && isString(m.id) && isValidCondition(m.when)) as ReviewMoment[])
        : [],
    };
  return manifest;
}
