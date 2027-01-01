/**
 * Push reminders in the dashboard: form parsing, message keys for refusals (texts in Push.json), and the calls to the
 * `push` edge function (credentials and sends go there, never through the browser's Supabase
 * client). The rules (text limits, manifest message, token types) come from @iauti/platform-push.
 */
import type { createTranslator, Messages } from 'next-intl';
import { messageFromManifest, messageProblem, type Audience, type Provider, type PushMessage, type Via } from '@iauti/platform-push';

export { messageFromManifest } from '@iauti/platform-push';
export type { Audience, Provider, PushMessage, Via } from '@iauti/platform-push';

/** The Push messages (English in messages/en/Push.json): getTranslations('Push') or useTranslations('Push'). */
export type PushT = ReturnType<typeof createTranslator<Messages, 'Push'>>;

/** Field names double as message keys: `Push.fields.<name>`, and `Push.fieldHints.<hint>`. */
export type ProviderFieldName = 'url' | 'appId' | 'restApiKey' | 'keyId' | 'teamId' | 'bundleId' | 'p8' | 'serviceAccount' | 'accessToken';
export type ProviderFieldHint = 'url' | 'p8' | 'serviceAccount' | 'accessToken';

export interface ProviderField {
  name: ProviderFieldName;
  /** Has a hint under `Push.fieldHints`. */
  hint?: ProviderFieldHint;
  kind: 'text' | 'secret' | 'textarea';
  placeholder?: string;
  optional?: boolean;
  /** For textareas: the file types its upload button offers. */
  accept?: string;
}

export interface ProviderInfo {
  /** A product name, the same in every language. The blurb is `Push.providers.blurb.<provider>`. */
  label: string;
  cloud: boolean;
  fields: ProviderField[];
}

/** What each provider asks for, in the order the page shows them. */
export const PROVIDER_INFO: Record<Provider, ProviderInfo> = {
  webhook: {
    label: 'Webhook',
    cloud: false,
    fields: [{ name: 'url', kind: 'text', placeholder: 'https://example.com/hooks/iauti', hint: 'url' }],
  },
  onesignal: {
    label: 'OneSignal',
    cloud: false,
    fields: [
      { name: 'appId', kind: 'text', placeholder: '00000000-0000-0000-0000-000000000000' },
      { name: 'restApiKey', kind: 'secret' },
    ],
  },
  apns: {
    label: 'Apple (APNs)',
    cloud: true,
    fields: [
      { name: 'keyId', kind: 'text', placeholder: 'ABC123DEFG' },
      { name: 'teamId', kind: 'text', placeholder: 'TEAM123456' },
      { name: 'bundleId', kind: 'text', placeholder: 'com.example.app' },
      { name: 'p8', kind: 'textarea', accept: '.p8,.pem,text/plain', placeholder: '-----BEGIN PRIVATE KEY-----', hint: 'p8' },
    ],
  },
  fcm: {
    label: 'Firebase (FCM)',
    cloud: true,
    fields: [{ name: 'serviceAccount', kind: 'textarea', accept: '.json,application/json', placeholder: '{ "type": "service_account", … }', hint: 'serviceAccount' }],
  },
  expo: {
    label: 'Expo push',
    cloud: true,
    fields: [{ name: 'accessToken', kind: 'secret', optional: true, hint: 'accessToken' }],
  },
};

export const PROVIDER_ORDER: Provider[] = ['webhook', 'onesignal', 'apns', 'fcm', 'expo'];

export const isProviderName = (v: unknown): v is Provider => typeof v === 'string' && (PROVIDER_ORDER as string[]).includes(v);

/** The provider form as the edge function's `config`. Field names come from PROVIDER_INFO only. */
export function providerConfigFromForm(provider: Provider, form: FormData): Record<string, string> {
  const out: Record<string, string> = {};
  for (const f of PROVIDER_INFO[provider].fields) out[f.name] = String(form.get(f.name) ?? '').trim();
  return out;
}

/** Apple names key files `AuthKey_<KEY ID>.p8`; the id fills the Key ID field. */
export const keyIdFromP8Name = (name: string) => /^AuthKey_([A-Z0-9]{10})\.p8$/i.exec(name.trim())?.[1]?.toUpperCase() ?? null;

/** "Configured: key id ABC123DEFG, team TEAM123456": never a secret, only what the summary holds. */
export function summaryLine(t: PushT, provider: Provider, summary: Record<string, unknown> | null | undefined): string {
  const s = summary ?? {};
  const v = (k: string) => (typeof s[k] === 'string' ? (s[k] as string) : '');
  switch (provider) {
    case 'webhook':
      return v('host') ? t('summary.webhook', { host: v('host') }) : t('summary.configured');
    case 'onesignal':
      return v('appId') ? t('summary.onesignal', { appId: v('appId') }) : t('summary.configured');
    case 'apns':
      return t('summary.apns', { keyId: v('keyId') || '…', teamId: v('teamId') || '…', bundleId: v('bundleId') || '…' });
    case 'fcm':
      return v('clientEmail')
        ? t('summary.fcmEmail', { projectId: v('projectId') || '…', clientEmail: v('clientEmail') })
        : t('summary.fcm', { projectId: v('projectId') || '…' });
    case 'expo':
      return s.accessToken === true ? t('summary.expoToken') : t('summary.configured');
  }
}

/** Reasons and codes from the push function and the push RPCs, as keys under `Push.errors`. */
const REASONS = {
  audience: 'audience',
  'audience.platform': 'audiencePlatform',
  'audience.outcomes': 'audienceOutcomes',
  'audience.below': 'audienceBelow',
  'audience.below_above_latest': 'audienceBelowAboveLatest',
  'audience.empty': 'audienceEmpty',
  message: 'message',
  'message.locales': 'messageLocales',
  'message.locale': 'messageLocale',
  'message.text': 'messageText',
  'webhook.url': 'webhookUrl',
  'onesignal.appId': 'onesignalAppId',
  'onesignal.restApiKey': 'onesignalRestApiKey',
  'apns.keyId': 'apnsKeyId',
  'apns.teamId': 'apnsTeamId',
  'apns.bundleId': 'apnsBundleId',
  'apns.p8': 'apnsP8',
  'fcm.serviceAccount': 'fcmServiceAccount',
  'fcm.privateKey': 'fcmPrivateKey',
  'expo.accessToken': 'expoAccessToken',
  PT402: 'cloudPlan',
  PT403: 'ownerOnly',
  PT409: 'providerFirst',
  '28000': 'signIn',
  not_configured: 'notConfigured',
  unreachable: 'unreachable',
} as const;

const OTHER_ERRORS = ['generic', 'unavailable', 'notRemoved', 'pickProvider', 'days'] as const;
export type PushErrorKey = (typeof REASONS)[keyof typeof REASONS] | (typeof OTHER_ERRORS)[number];
const ERROR_KEYS = new Set<string>([...Object.values(REASONS), ...OTHER_ERRORS]);
/** For a key that came back in a URL (`?push_error=`). */
export const isPushErrorKey = (v: unknown): v is PushErrorKey => typeof v === 'string' && ERROR_KEYS.has(v);

const reasonKey = (v: unknown): PushErrorKey | null =>
  typeof v === 'string' && Object.hasOwn(REASONS, v) ? REASONS[v as keyof typeof REASONS] : null;

/** The key (under `Push.errors`) for a refusal: HTTP error code or SQLSTATE, and the short reason. */
export function pushErrorKey(code: unknown, reason?: unknown, fallback: PushErrorKey = 'generic'): PushErrorKey {
  return reasonKey(reason) ?? reasonKey(code) ?? fallback;
}

/** A refusal (HTTP error code or SQLSTATE, and the short reason) as a sentence. */
export function pushErrorMessage(t: PushT, code: unknown, reason?: unknown, fallback: PushErrorKey = 'generic'): string {
  return t(`errors.${pushErrorKey(code, reason, fallback)}`);
}

/** A PostgREST error from the push RPCs: the SQLSTATE is `code`, the reason the message. */
export const pushDbError = (t: PushT, error: { code?: string; message?: string } | null | undefined, fallback?: PushErrorKey) =>
  error ? pushErrorMessage(t, error.code, error.message, fallback) : null;

/** A failed call: its code and reason, read with pushErrorMessage (fallback: "unavailable"). */
export type PushCall<T> = { ok: true; data: T } | { ok: false; code: unknown; reason?: unknown };

/** The sentence for a failed callPush. */
export const callError = (t: PushT, r: { code: unknown; reason?: unknown }) => pushErrorMessage(t, r.code, r.reason, 'unavailable');

/** POST /functions/v1/push/<path> as the signed-in user. */
export async function callPush<T>(
  path: 'providers' | 'send',
  body: Record<string, unknown>,
  { supabaseUrl, anonKey, accessToken, fetch: doFetch = fetch }: { supabaseUrl: string; anonKey: string; accessToken: string; fetch?: typeof fetch },
): Promise<PushCall<T>> {
  let res: Response;
  try {
    res = await doFetch(`${supabaseUrl.replace(/\/$/, '')}/functions/v1/push/${path}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${accessToken}`, apikey: anonKey, 'content-type': 'application/json' },
      body: JSON.stringify(body),
      cache: 'no-store',
    });
  } catch {
    return { ok: false, code: 'unreachable' };
  }
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (res.ok) return { ok: true, data: json as T };
  if (res.status === 401) return { ok: false, code: '28000' };
  return { ok: false, code: json.error, reason: json.reason };
}

/** platform, should/must update, and/or below a version. */
export function audienceFromForm(form: FormData): Audience {
  const outcomes = (['recommended', 'required'] as const).filter((o) => form.get(o) === 'on');
  const below = String(form.get('below') ?? '').trim();
  return { platform: String(form.get('platform') ?? ''), ...(outcomes.length ? { outcomes } : {}), ...(below ? { below } : {}) };
}

/** `locales` (comma list) with `title:<locale>` and `body:<locale>` per language; empty languages dropped. */
export function messageFromForm(form: FormData): { message: PushMessage; problem: string | null } {
  const message: PushMessage = {};
  for (const locale of String(form.get('locales') ?? '').split(',').map((l) => l.trim()).filter(Boolean)) {
    const title = String(form.get(`title:${locale}`) ?? '').trim();
    const body = String(form.get(`body:${locale}`) ?? '').trim();
    if (!title && !body) continue;
    message[locale] = { title, body };
  }
  return { message, problem: messageProblem(message) };
}

/** The platform's update message from the live manifest, as push text (the compose defaults). */
export function defaultMessage(manifest: unknown, platform: string): PushMessage {
  const platforms = (manifest as { platforms?: Record<string, { message?: unknown }> } | null)?.platforms ?? {};
  return messageFromManifest(platforms[platform]?.message);
}

export const manifestPlatforms = (manifest: unknown): string[] =>
  Object.keys((manifest as { platforms?: Record<string, unknown> } | null)?.platforms ?? {}).sort();

/** Delivery routes the project can use now: its free providers, and cloud when it has the plan and a cloud provider. Labels: `Push.via.<via>`. */
export function viaOptions(cloudPush: boolean, providers: Provider[]): Via[] {
  const out: Via[] = [];
  if (cloudPush && providers.some((p) => PROVIDER_INFO[p].cloud)) out.push('cloud');
  if (providers.includes('webhook')) out.push('webhook');
  if (providers.includes('onesignal')) out.push('onesignal');
  return out;
}

/** "iOS · should or must update", "Android · below 2.4". */
export function audienceLabel(t: PushT, audience: unknown): string {
  const a = (audience ?? {}) as { platform?: unknown; outcomes?: unknown; below?: unknown };
  const parts: string[] = [];
  const outcomes = Array.isArray(a.outcomes) ? a.outcomes : [];
  const must = outcomes.includes('required');
  const should = outcomes.some((o) => o !== 'required');
  if (should || must) parts.push(t(should && must ? 'audience.both' : must ? 'audience.required' : 'audience.recommended'));
  if (typeof a.below === 'string' && a.below) parts.push(t('audience.below', { version: a.below }));
  return [typeof a.platform === 'string' ? a.platform : '?', parts.join(', ') || '—'].join(' · ');
}

export interface Overview {
  cloudPush: boolean;
  providers: { provider: Provider; summary: Record<string, unknown>; updatedAt: string }[];
  settings: { newVersionDays: number | null; belowMinimumDays: number | null };
}

export function overviewOf(data: unknown): Overview {
  const d = (data ?? {}) as { cloudPush?: unknown; providers?: unknown; settings?: { newVersionDays?: unknown; belowMinimumDays?: unknown } };
  const days = (v: unknown) => (typeof v === 'number' ? v : null);
  return {
    cloudPush: d.cloudPush === true,
    providers: (Array.isArray(d.providers) ? d.providers : [])
      .filter((p): p is { provider: Provider; summary?: Record<string, unknown>; updatedAt?: string } => isProviderName((p as { provider?: unknown })?.provider))
      .map((p) => ({ provider: p.provider, summary: p.summary ?? {}, updatedAt: String(p.updatedAt ?? '') })),
    settings: { newVersionDays: days(d.settings?.newVersionDays), belowMinimumDays: days(d.settings?.belowMinimumDays) },
  };
}

export interface AudienceCount {
  matched: number;
  capped: number;
  ready: number;
  apns: number;
  fcm: number;
  expo: number;
  identified: number;
}

export function countOf(data: unknown): AudienceCount {
  const d = (data ?? {}) as Record<string, unknown>;
  const n = (k: string) => (typeof d[k] === 'number' ? (d[k] as number) : 0);
  return { matched: n('matched'), capped: n('capped'), ready: n('ready'), apns: n('apns'), fcm: n('fcm'), expo: n('expo'), identified: n('identified') };
}

/** "42 will get it" plus what holds the rest back. */
export function countLine(t: PushT, c: AudienceCount, via: Via): string {
  if (!c.matched) return t('count.none');
  const held: string[] = [];
  if (c.capped) held.push(t('count.capped', { count: c.capped }));
  const noRoute = c.matched - c.capped - c.ready;
  if (via === 'cloud' && noRoute > 0) held.push(t('count.noRoute', { count: noRoute }));
  return held.length
    ? t('count.lineHeld', { ready: c.ready, matched: c.matched, held: held.join('; ') })
    : t('count.line', { ready: c.ready, matched: c.matched });
}

/** The automatic reminder settings form: empty or unchecked switches a reminder off. `problem` is a `Push.errors` key. */
export function autoSettingsFromForm(form: FormData): { newVersionDays: number | null; belowMinimumDays: number | null; problem: 'days' | null } {
  const read = (on: string, days: string, min: number) => {
    if (form.get(on) !== 'on') return { v: null, bad: false };
    const n = Number(String(form.get(days) ?? '').trim());
    return Number.isInteger(n) && n >= min && n <= 60 ? { v: n, bad: false } : { v: null, bad: true };
  };
  const a = read('newVersion', 'newVersionDays', 1);
  const b = read('belowMinimum', 'belowMinimumDays', 0);
  return { newVersionDays: a.v, belowMinimumDays: b.v, problem: a.bad || b.bad ? 'days' : null };
}
