/**
 * Push reminders in the dashboard: form parsing, sentences for refusals, and the calls to the
 * `push` edge function (credentials and sends go there, never through the browser's Supabase
 * client). The rules (text limits, manifest message, token types) come from @iauti/platform-push.
 */
import { messageFromManifest, messageProblem, type Audience, type Provider, type PushMessage, type Via } from '@iauti/platform-push';

export { messageFromManifest } from '@iauti/platform-push';
export type { Audience, Provider, PushMessage, Via } from '@iauti/platform-push';

export interface ProviderField {
  name: string;
  label: string;
  hint?: string;
  kind: 'text' | 'secret' | 'textarea';
  placeholder?: string;
  optional?: boolean;
  /** For textareas: the file types its upload button offers. */
  accept?: string;
}

export interface ProviderInfo {
  label: string;
  cloud: boolean;
  blurb: string;
  fields: ProviderField[];
}

/** What each provider asks for, in the order the page shows them. */
export const PROVIDER_INFO: Record<Provider, ProviderInfo> = {
  webhook: {
    label: 'Webhook',
    cloud: false,
    blurb: 'We pick the installs and POST them to your endpoint, signed. You send the pushes.',
    fields: [{ name: 'url', label: 'Endpoint URL', kind: 'text', placeholder: 'https://example.com/hooks/iauti', hint: 'HTTPS only. You get a signing secret once, after saving.' }],
  },
  onesignal: {
    label: 'OneSignal',
    cloud: false,
    blurb: 'Sends through your OneSignal app to external_id = your user id, or to the push token.',
    fields: [
      { name: 'appId', label: 'App ID', kind: 'text', placeholder: '00000000-0000-0000-0000-000000000000' },
      { name: 'restApiKey', label: 'REST API key', kind: 'secret' },
    ],
  },
  apns: {
    label: 'Apple (APNs)',
    cloud: true,
    blurb: 'Straight to iPhones and iPads with your .p8 key. App Store and TestFlight installs go to production, dev builds to the sandbox.',
    fields: [
      { name: 'keyId', label: 'Key ID', kind: 'text', placeholder: 'ABC123DEFG' },
      { name: 'teamId', label: 'Team ID', kind: 'text', placeholder: 'TEAM123456' },
      { name: 'bundleId', label: 'Bundle ID', kind: 'text', placeholder: 'com.example.app' },
      { name: 'p8', label: 'Key file (.p8)', kind: 'textarea', accept: '.p8,.pem,text/plain', placeholder: '-----BEGIN PRIVATE KEY-----', hint: 'Upload the AuthKey_….p8 file (fills in the key ID) or paste its text.' },
    ],
  },
  fcm: {
    label: 'Firebase (FCM)',
    cloud: true,
    blurb: 'Android devices through FCM HTTP v1 with a service account.',
    fields: [{ name: 'serviceAccount', label: 'Service account JSON', kind: 'textarea', accept: '.json,application/json', placeholder: '{ "type": "service_account", … }', hint: 'Firebase console → Project settings → Service accounts → Generate new private key, then upload the JSON file or paste it.' }],
  },
  expo: {
    label: 'Expo push',
    cloud: true,
    blurb: 'For ExponentPushToken[…] tokens from expo-notifications.',
    fields: [{ name: 'accessToken', label: 'Access token', kind: 'secret', optional: true, hint: 'Only if you turned on enhanced push security in Expo.' }],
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
export function summaryLine(provider: Provider, summary: Record<string, unknown> | null | undefined): string {
  const s = summary ?? {};
  const v = (k: string) => (typeof s[k] === 'string' ? (s[k] as string) : '');
  switch (provider) {
    case 'webhook':
      return v('host') ? `Configured: posts to ${v('host')}` : 'Configured';
    case 'onesignal':
      return v('appId') ? `Configured: app ${v('appId')}` : 'Configured';
    case 'apns':
      return `Configured: key id ${v('keyId') || '…'}, team ${v('teamId') || '…'}, ${v('bundleId') || '…'}`;
    case 'fcm':
      return `Configured: project ${v('projectId') || '…'}${v('clientEmail') ? `, ${v('clientEmail')}` : ''}`;
    case 'expo':
      return s.accessToken === true ? 'Configured, with an access token' : 'Configured';
  }
}

const REASONS: Record<string, string> = {
  audience: 'Pick who gets the reminder.',
  'audience.platform': 'Pick a platform.',
  'audience.outcomes': 'Pick “should update”, “must update” or both.',
  'audience.below': 'Version: numbers like 2.4 or 2.4.1.',
  'audience.below_above_latest': 'That version is above the latest and the minimum in your rules. Reminders only go to installs that can update.',
  'audience.empty': 'Pick “should update”, “must update” or a version.',
  message: 'Write a title and a text.',
  'message.locales': 'Write the text in 1 to 30 languages.',
  'message.locale': 'A language code is not valid (use en, de, pt-BR …).',
  'message.text': 'Each language needs a title (up to 80 characters) and a text (up to 240).',
  'webhook.url': 'Endpoint: a full https:// URL, without a user name or password.',
  'onesignal.appId': 'App ID: the UUID from OneSignal → Settings → Keys & IDs.',
  'onesignal.restApiKey': 'REST API key: paste the whole key.',
  'apns.keyId': 'Key ID: the 10 characters next to the key in Apple Developer.',
  'apns.teamId': 'Team ID: the 10 characters from Apple Developer → Membership.',
  'apns.bundleId': 'Bundle ID: the app’s identifier, like com.example.app.',
  'apns.p8': 'That is not an APNs key. Upload the .p8 file or paste all of it, BEGIN and END lines included.',
  'fcm.serviceAccount': 'That is not a Firebase service account JSON.',
  'fcm.privateKey': 'The service account’s private_key could not be read.',
  'expo.accessToken': 'Access token: too long.',
};

/** A refusal (HTTP error code or SQLSTATE, and the short reason) as a sentence. */
export function pushErrorMessage(code: unknown, reason?: unknown, fallback = 'That did not work. Try again.'): string {
  if (typeof reason === 'string' && REASONS[reason]) return REASONS[reason];
  if (typeof code === 'string' && REASONS[code]) return REASONS[code];
  switch (code) {
    case 'PT402':
      return 'IAUTI Cloud delivery and automatic reminders are part of Pro. Send through your webhook or OneSignal, or upgrade.';
    case 'PT403':
      return 'Only an owner of this app can do that.';
    case 'PT409':
      return 'Set up that provider first.';
    case '28000':
      return 'Sign in again.';
    case 'not_configured':
      return 'Push is not set up on this server yet.';
    default:
      return fallback;
  }
}

/** A PostgREST error from the push RPCs: the SQLSTATE is `code`, the reason the message. */
export const pushDbError = (error: { code?: string; message?: string } | null | undefined, fallback?: string) =>
  error ? pushErrorMessage(error.code, error.message, fallback) : null;

export type PushCall<T> = { ok: true; data: T } | { ok: false; error: string };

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
    return { ok: false, error: 'Could not reach the server. Try again.' };
  }
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (res.ok) return { ok: true, data: json as T };
  if (res.status === 401) return { ok: false, error: 'Sign in again.' };
  return { ok: false, error: pushErrorMessage(json.error, json.reason, 'Push is unavailable right now. Try again.') };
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

/** Delivery routes the project can use now: its free providers, and cloud when it has the plan and a cloud provider. */
export function viaOptions(cloudPush: boolean, providers: Provider[]): { value: Via; label: string }[] {
  const out: { value: Via; label: string }[] = [];
  if (cloudPush && providers.some((p) => PROVIDER_INFO[p].cloud)) out.push({ value: 'cloud', label: 'IAUTI Cloud (APNs, FCM, Expo)' });
  if (providers.includes('webhook')) out.push({ value: 'webhook', label: 'Your webhook' });
  if (providers.includes('onesignal')) out.push({ value: 'onesignal', label: 'OneSignal' });
  return out;
}

/** "iOS · should or must update", "Android · below 2.4". */
export function audienceLabel(audience: unknown): string {
  const a = (audience ?? {}) as { platform?: unknown; outcomes?: unknown; below?: unknown };
  const parts: string[] = [];
  const outcomes = Array.isArray(a.outcomes) ? a.outcomes : [];
  if (outcomes.length) parts.push(outcomes.map((o) => (o === 'required' ? 'must' : 'should')).join(' or ') + ' update');
  if (typeof a.below === 'string' && a.below) parts.push(`below ${a.below}`);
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
export function countLine(c: AudienceCount, via: Via): string {
  if (!c.matched) return 'No installs match right now.';
  const held: string[] = [];
  if (c.capped) held.push(`${c.capped} had a reminder in the last 7 days`);
  const noRoute = c.matched - c.capped - c.ready;
  if (via === 'cloud' && noRoute > 0) held.push(`${noRoute} use a provider you have not set up`);
  return `${c.ready} of ${c.matched} will get it${held.length ? ` (${held.join('; ')})` : ''}.`;
}

/** The automatic reminder settings form: empty or unchecked switches a reminder off. */
export function autoSettingsFromForm(form: FormData): { newVersionDays: number | null; belowMinimumDays: number | null; problem: string | null } {
  const read = (on: string, days: string, min: number) => {
    if (form.get(on) !== 'on') return { v: null, bad: false };
    const n = Number(String(form.get(days) ?? '').trim());
    return Number.isInteger(n) && n >= min && n <= 60 ? { v: n, bad: false } : { v: null, bad: true };
  };
  const a = read('newVersion', 'newVersionDays', 1);
  const b = read('belowMinimum', 'belowMinimumDays', 0);
  return { newVersionDays: a.v, belowMinimumDays: b.v, problem: a.bad || b.bad ? 'Days: a whole number, 1–60 for a new version, 0–60 below the minimum.' : null };
}
