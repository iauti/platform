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

export type LocalizedText = Record<string, { title?: string; body?: string; action?: string }>;

export interface PlatformEntry {
  minimum?: string;
  latest?: string;
  minOs?: string;
  storeUrl?: string;
  skip?: string[];
  exempt?: string[];
  message?: LocalizedText;
}
export interface Rule {
  id: string;
  when?: Condition;
  outcome: Outcome;
  target?: string;
  message?: LocalizedText;
  url?: string;
}
export interface Notice {
  id: string;
  when?: Condition;
  style?: 'banner' | 'sheet';
  dismissible?: boolean;
  url?: string;
  text: LocalizedText;
}
export type FeedbackKind = 'bug' | 'idea' | 'question' | 'praise';
export interface FeedbackSettings {
  enabled?: boolean;
  when?: Condition;
  shake?: boolean;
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
          (r.when === undefined || isObject(r.when)),
      ) as Rule[])
    : [];
  manifest.notices = Array.isArray(value.notices)
    ? (value.notices.filter(
        (n) =>
          isObject(n) &&
          isString(n.id) &&
          n.id.length > 0 &&
          isObject(n.text) &&
          (n.when === undefined || isObject(n.when)),
      ) as Notice[])
    : [];
  if (!isObject(value.feedback)) delete manifest.feedback;
  if (!isObject(value.review)) delete manifest.review;
  else if (manifest.review)
    manifest.review = {
      ...manifest.review,
      moments: Array.isArray(value.review.moments)
        ? (value.review.moments.filter((m) => isObject(m) && isString(m.id)) as ReviewMoment[])
        : [],
    };
  return manifest;
}
