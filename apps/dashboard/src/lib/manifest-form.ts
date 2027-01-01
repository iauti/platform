/**
 * Pure helpers behind the update-rules form. The form edits a plain manifest object (spec §1) and
 * keeps every key it does not know about, so nothing written in the JSON tab is lost.
 */

export type Obj = Record<string, unknown>;
export type Text = Record<string, { title?: string; body?: string; action?: string }>;

export const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Platforms the dashboard knows how to link to a store. Anything else is a custom key. */
export const KNOWN_PLATFORMS = [
  { key: 'ios', label: 'iOS', store: 'App Store' },
  { key: 'android', label: 'Android', store: 'Google Play' },
  { key: 'macos', label: 'macOS', store: 'Mac App Store' },
  { key: 'web', label: 'Web', store: null },
] as const;

export const platformName = (key: string) => KNOWN_PLATFORMS.find((p) => p.key === key)?.label ?? key;

/** A rule's outcomes (spec §3); their names and help text are in the `Rules.outcomes` messages. */
export const OUTCOMES = ['none', 'notice', 'recommended', 'required', 'block'] as const;
export type Outcome = (typeof OUTCOMES)[number];

// ── languages ─────────────────────────────────────────────────────────────────────────────

/** Every LocalizedText in the manifest, as [path, text]. */
export function texts(m: Obj): Text[] {
  const out: Text[] = [];
  const push = (t: unknown) => { if (isObj(t)) out.push(t as Text); };
  if (isObj(m.platforms)) for (const p of Object.values(m.platforms)) if (isObj(p)) push(p.message);
  if (Array.isArray(m.rules)) for (const r of m.rules) if (isObj(r)) push(r.message);
  if (Array.isArray(m.notices)) for (const n of m.notices) if (isObj(n)) push(n.text);
  return out;
}

/** Languages in use, `en` first (it is the fallback, spec §10), then in order of appearance. */
export function localesIn(m: Obj, extra: readonly string[] = []): string[] {
  const seen = new Set<string>(['en']);
  for (const t of texts(m)) for (const k of Object.keys(t)) seen.add(k);
  for (const k of extra) seen.add(k);
  return [...seen];
}

/** How many texts that say something in another language have nothing in `locale`. */
export function missingIn(m: Obj, locale: string): number {
  return texts(m).filter((t) => {
    const filled = Object.entries(t).filter(([, v]) => isObj(v) && Object.values(v).some((s) => typeof s === 'string' && s.trim()));
    return filled.length > 0 && !filled.some(([k]) => k === locale);
  }).length;
}

export const isLocale = (s: string) => /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(s);

// ── store links ───────────────────────────────────────────────────────────────────────────

export function storeUrlFor(platform: string, id: string): string | null {
  const v = id.trim();
  if (!v) return null;
  if (platform === 'ios' || platform === 'macos') {
    const n = v.replace(/^id/i, '');
    return /^\d{6,12}$/.test(n) ? `https://apps.apple.com/app/id${n}` : null;
  }
  if (platform === 'android') {
    return /^[a-zA-Z][\w]*(\.[a-zA-Z][\w]*)+$/.test(v) ? `https://play.google.com/store/apps/details?id=${v}` : null;
  }
  return null;
}

/** The App Store id or Play package inside a store URL, for the "ID" field. */
export function storeIdFrom(platform: string, url: string | undefined): string {
  if (!url) return '';
  if (platform === 'ios' || platform === 'macos') return url.match(/\/id(\d{6,12})/)?.[1] ?? '';
  if (platform === 'android') return url.match(/[?&]id=([\w.]+)/)?.[1] ?? '';
  return '';
}

/** Which store id a platform has: a Play package name, an App Store id, or none. */
export const storeIdKind = (platform: string): 'package' | 'appStore' | null =>
  platform === 'android' ? 'package' : platform === 'ios' || platform === 'macos' ? 'appStore' : null;

export const storeIdPlaceholder = (platform: string) =>
  platform === 'android' ? 'com.example.app' : '6836793095';

// ── conditions ────────────────────────────────────────────────────────────────────────────

/** Comparison operators as symbols; `in` ("one of") and `exists` ("is set") are words, in the messages. */
export const RANGE_OP_SYMBOL: Record<string, string> = { eq: '=', ne: '≠', lt: '<', lte: '≤', gt: '>', gte: '≥' };
export const RANGE_OPS = ['lt', 'lte', 'eq', 'ne', 'gte', 'gt', 'in'] as const;

/** The words describeWhen needs, keyed like the `Rules.when` messages. */
export type WhenKey =
  | 'or' | 'version' | 'os' | 'build' | 'range' | 'rangeIn' | 'source' | 'region' | 'rollout' | 'allowlist'
  | 'from' | 'until' | 'factSet' | 'factNotSet' | 'factIn' | 'factCompare';
export type WhenWords = (key: WhenKey, values?: Record<string, string | number>) => string;

function range(name: string, r: unknown, t: WhenWords): string[] {
  if (!isObj(r)) return [];
  return Object.entries(r)
    .filter(([, v]) => v !== undefined && v !== '' && !(Array.isArray(v) && v.length === 0))
    .map(([k, v]) => (k === 'in' && Array.isArray(v) ? t('rangeIn', { name, list: v.join(', ') }) : t('range', { name, op: RANGE_OP_SYMBOL[k] ?? k, value: String(v) })));
}

/** "iOS · version < 0.2.0 · 50 % of installs", in the words `t` gives. Empty string means everyone. */
export function describeWhen(when: unknown, t: WhenWords): string {
  if (!isObj(when)) return '';
  const or = ` ${t('or')} `;
  const parts: string[] = [];
  const pl = when.platform;
  if (typeof pl === 'string') parts.push(platformName(pl));
  else if (Array.isArray(pl) && pl.length) parts.push(pl.map((p) => platformName(String(p))).join(or));
  parts.push(...range(t('version'), when.version, t), ...range(t('os'), when.os, t), ...range(t('build'), when.build, t));
  if (Array.isArray(when.installSource) && when.installSource.length) parts.push(t('source', { list: when.installSource.join(or) }));
  if (Array.isArray(when.region) && when.region.length) parts.push(t('region', { list: when.region.join(', ') }));
  if (typeof when.rollout === 'number') parts.push(t('rollout', { percent: when.rollout }));
  if (Array.isArray(when.installAllowlist) && when.installAllowlist.length) parts.push(t('allowlist', { count: when.installAllowlist.length }));
  if (isObj(when.window)) {
    if (when.window.from) parts.push(t('from', { date: String(when.window.from).slice(0, 16).replace('T', ' ') }));
    if (when.window.until) parts.push(t('until', { date: String(when.window.until).slice(0, 16).replace('T', ' ') }));
  }
  if (Array.isArray(when.facts)) for (const f of when.facts) {
    if (!isObj(f) || typeof f.fact !== 'string' || !f.fact.trim()) continue;
    const op = Object.keys(f).find((k) => k !== 'fact');
    if (!op) continue;
    const fact = String(f.fact);
    if (op === 'exists') parts.push(t(f.exists ? 'factSet' : 'factNotSet', { fact }));
    else if (op === 'in') parts.push(t('factIn', { fact, value: JSON.stringify(f[op]) }));
    else parts.push(t('factCompare', { fact, op: RANGE_OP_SYMBOL[op] ?? op, value: JSON.stringify(f[op]) }));
  }
  return parts.join(' · ');
}

// ── editing ───────────────────────────────────────────────────────────────────────────────

const empty = (v: unknown) =>
  v === undefined || v === '' || (Array.isArray(v) && v.length === 0) || (isObj(v) && Object.keys(v).length === 0);

/** A copy of `o` with `key` set, or removed when the value is empty. */
export function setKey<T extends Obj>(o: T, key: string, value: unknown): T {
  const next = { ...o } as Obj;
  if (empty(value)) delete next[key];
  else next[key] = value;
  return next as T;
}

/** Set one field of one language in a LocalizedText; drops the language once all its fields are empty. */
export function setText(t: unknown, locale: string, field: 'title' | 'body' | 'action', value: string): Text | undefined {
  const base: Text = isObj(t) ? { ...(t as Text) } : {};
  const entry = setKey({ ...(base[locale] ?? {}) }, field, value);
  if (empty(entry)) delete base[locale];
  else base[locale] = entry;
  return empty(base) ? undefined : base;
}

/** "0.1.9, 0.2.0" ⇄ ["0.1.9", "0.2.0"]. */
export const splitList = (s: string) => s.split(/[\s,]+/).map((x) => x.trim()).filter(Boolean);

export const VERSION_RE = /^v?[0-9]+(\.[0-9A-Za-z]+)*(-.+)?$/;

/** A problem found in the manifest, as a `Rules.problems` message key and its values. */
export type ProblemKey =
  | 'minimumNotVersion' | 'latestNotVersion' | 'minOsNotVersion' | 'storeUrlHttps' | 'targetNotVersion'
  | 'ruleNeedsId' | 'ruleIdTwice' | 'noticeNeedsId' | 'noticeIdTwice' | 'noticeNoText' | 'ruleNoCondition';
export interface Problem { key: ProblemKey; values: Record<string, string | number> }

/**
 * `errors` block publishing: the SDK readers would drop those entries silently.
 * `warnings` are allowed but worth a second look.
 */
export function problems(m: Obj): { errors: Problem[]; warnings: Problem[] } {
  const out: Problem[] = [];
  const warnings: Problem[] = [];
  const version = (key: ProblemKey, values: Record<string, string | number>, v: unknown) => {
    if (v !== undefined && (typeof v !== 'string' || !VERSION_RE.test(v))) out.push({ key, values: { ...values, value: String(v) } });
  };
  if (isObj(m.platforms)) for (const [k, p] of Object.entries(m.platforms)) {
    if (!isObj(p)) continue;
    const platform = platformName(k);
    version('minimumNotVersion', { platform }, p.minimum);
    version('latestNotVersion', { platform }, p.latest);
    version('minOsNotVersion', { platform }, p.minOs);
    if (typeof p.storeUrl === 'string' && p.storeUrl && !/^https?:\/\//.test(p.storeUrl)) out.push({ key: 'storeUrlHttps', values: { platform } });
  }
  const ids = new Set<string>();
  const checkId = (kind: 'rule' | 'notice', i: number, id: unknown) => {
    if (typeof id !== 'string' || !id.trim()) out.push({ key: kind === 'rule' ? 'ruleNeedsId' : 'noticeNeedsId', values: { n: i + 1 } });
    else if (ids.has(`${kind}:${id}`)) out.push({ key: kind === 'rule' ? 'ruleIdTwice' : 'noticeIdTwice', values: { id } });
    else ids.add(`${kind}:${id}`);
  };
  if (Array.isArray(m.rules)) m.rules.forEach((r, i) => {
    if (!isObj(r)) return;
    checkId('rule', i, r.id);
    version('targetNotVersion', { n: i + 1 }, r.target);
    if (!isObj(r.when) || Object.keys(r.when).length === 0) warnings.push({ key: 'ruleNoCondition', values: { id: String(r.id ?? i + 1) } });
  });
  if (Array.isArray(m.notices)) m.notices.forEach((n, i) => {
    if (!isObj(n)) return;
    checkId('notice', i, n.id);
    if (!isObj(n.text) || Object.keys(n.text).length === 0) out.push({ key: 'noticeNoText', values: { n: i + 1 } });
  });
  return { errors: out, warnings };
}

/** Spec §9.1 feedback triggers, as the editor shows them. */
export const FEEDBACK_TRIGGERS = ['shake', 'error', 'screenshot'] as const;
export type FeedbackTriggerKey = (typeof FEEDBACK_TRIGGERS)[number];
export interface FeedbackTriggerValue {
  action: 'ask' | 'form' | 'off';
  screenshot: 'attach' | 'offer' | 'off';
  kind?: string;
  userCanDisable: boolean;
}
const LEGACY_TRIGGER: Partial<Record<FeedbackTriggerKey, string>> = { shake: 'shake', error: 'onError' };
const TRIGGER_ACTIONS = ['ask', 'form', 'off'];
const SCREENSHOT_MODES = ['attach', 'offer', 'off'];

/** How a trigger reads, the way the SDKs resolve it: `triggers.<t>` wins over the legacy boolean. */
export function readTrigger(feedback: Obj, trigger: FeedbackTriggerKey): FeedbackTriggerValue {
  const raw = isObj(feedback.triggers) ? feedback.triggers[trigger] : undefined;
  if (isObj(raw) && (raw.action === undefined || TRIGGER_ACTIONS.includes(raw.action as string)))
    return {
      action: (raw.action as FeedbackTriggerValue['action'] | undefined) ?? 'ask',
      screenshot: SCREENSHOT_MODES.includes(raw.screenshot as string) ? (raw.screenshot as FeedbackTriggerValue['screenshot']) : 'offer',
      ...(typeof raw.kind === 'string' ? { kind: raw.kind } : {}),
      userCanDisable: raw.userCanDisable === true,
    };
  const legacy = LEGACY_TRIGGER[trigger];
  return { action: legacy && feedback[legacy] === true ? 'ask' : 'off', screenshot: 'offer', userCanDisable: false };
}

/**
 * Writes a trigger as `triggers.<t>` and keeps its legacy boolean (`shake`, `onError`) in step, so
 * apps on SDKs older than triggers still turn it on (they always ask first).
 */
export function setTrigger(feedback: Obj, trigger: FeedbackTriggerKey, value: FeedbackTriggerValue): Obj {
  const entry =
    value.action === 'off'
      ? undefined
      : {
          action: value.action,
          ...(value.screenshot !== 'offer' ? { screenshot: value.screenshot } : {}),
          ...(value.kind ? { kind: value.kind } : {}),
          ...(value.userCanDisable ? { userCanDisable: true } : {}),
        };
  let next = setKey(feedback, 'triggers', setKey(isObj(feedback.triggers) ? feedback.triggers : {}, trigger, entry));
  const legacy = LEGACY_TRIGGER[trigger];
  if (legacy) next = setKey(next, legacy, value.action === 'off' ? undefined : true);
  return next;
}
