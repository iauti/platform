/**
 * What the "Add an app" wizard collects, and the first manifest it becomes. Pure: the server
 * action validates with it, the form uses the same checks for inline hints, tests cover both.
 */
import { appStoreUrl, BUNDLE_RE, playUrl, SLUG_RE } from './stores';
import { VERSION_RE } from './manifest-form';

export type FeedbackEmail = 'optional' | 'required' | 'hidden';

export interface NewAppInput {
  name: string;
  slug: string;
  ios: { enabled: boolean; bundleId: string; storeId: string; storeUrl: string; version: string; minOs: string };
  android: { enabled: boolean; packageName: string; storeUrl: string; version: string };
  seed: {
    /** Store links and minimum OS in `platforms`. */
    stores: boolean;
    /** The store's current version as `latest` (a dismissible prompt below it; never blocking). */
    latest: boolean;
    feedback: boolean;
    feedbackEmail: FeedbackEmail;
    screenshot: boolean;
    shake: boolean;
  };
}

export const emptyInput = (): NewAppInput => ({
  name: '',
  slug: '',
  ios: { enabled: false, bundleId: '', storeId: '', storeUrl: '', version: '', minOs: '' },
  android: { enabled: false, packageName: '', storeUrl: '', version: '' },
  seed: { stores: true, latest: true, feedback: true, feedbackEmail: 'optional', screenshot: true, shake: false },
});

/** Why a field is wrong, as a code the wizard words (`NewApp.errors.<code>`). */
export type FieldError = 'name' | 'slug' | 'bundleId' | 'storeId' | 'storeUrl' | 'version' | 'osVersion' | 'packageName' | 'taken';

export type Errors = Partial<Record<'name' | 'slug' | 'ios.bundleId' | 'ios.storeId' | 'ios.storeUrl' | 'ios.version' | 'ios.minOs' | 'android.packageName' | 'android.storeUrl' | 'android.version', FieldError>>;

/** Trimmed strings, lower-case slug. Validate and save this, not the raw form state. */
export function normalize(input: NewAppInput): NewAppInput {
  const t = (v: unknown) => String(v ?? '').trim();
  const { ios, android, seed } = input;
  return {
    name: t(input.name),
    slug: t(input.slug).toLowerCase(),
    ios: { enabled: ios.enabled === true, bundleId: t(ios.bundleId), storeId: t(ios.storeId).replace(/^id/i, ''), storeUrl: t(ios.storeUrl), version: t(ios.version), minOs: t(ios.minOs) },
    android: { enabled: android.enabled === true, packageName: t(android.packageName), storeUrl: t(android.storeUrl), version: t(android.version) },
    seed: {
      stores: seed.stores === true,
      latest: seed.latest === true,
      feedback: seed.feedback === true,
      feedbackEmail: (['optional', 'required', 'hidden'] as const).includes(seed.feedbackEmail) ? seed.feedbackEmail : 'optional',
      screenshot: seed.screenshot === true,
      shake: seed.shake === true,
    },
  };
}

const URL_RE = /^https?:\/\/\S+$/i;
const badVersion = (v: string) => v !== '' && !VERSION_RE.test(v);

export function validate(input: NewAppInput): Errors {
  const e: Errors = {};
  const name = input.name.trim();
  if (!name || name.length > 120) e.name = 'name';
  if (!SLUG_RE.test(input.slug)) e.slug = 'slug';
  const { ios, android } = input;
  if (ios.enabled) {
    if (ios.bundleId && !BUNDLE_RE.test(ios.bundleId)) e['ios.bundleId'] = 'bundleId';
    if (ios.storeId && !/^\d{6,12}$/.test(ios.storeId)) e['ios.storeId'] = 'storeId';
    if (ios.storeUrl && !URL_RE.test(ios.storeUrl)) e['ios.storeUrl'] = 'storeUrl';
    if (badVersion(ios.version)) e['ios.version'] = 'version';
    if (badVersion(ios.minOs)) e['ios.minOs'] = 'osVersion';
  }
  if (android.enabled) {
    if (android.packageName && !BUNDLE_RE.test(android.packageName)) e['android.packageName'] = 'packageName';
    if (android.storeUrl && !URL_RE.test(android.storeUrl)) e['android.storeUrl'] = 'storeUrl';
    if (badVersion(android.version)) e['android.version'] = 'version';
  }
  return e;
}

/** The store URL to use: what was typed, else one built from the id. */
export const iosStoreUrl = (ios: NewAppInput['ios']) => ios.storeUrl.trim() || (ios.storeId ? appStoreUrl(ios.storeId) : '');
export const androidStoreUrl = (a: NewAppInput['android']) => a.storeUrl.trim() || (a.packageName ? playUrl(a.packageName) : '');

/**
 * The manifest body for revision 1 (the server adds schemaVersion, app, manifestVersion and
 * publishedAt). No minimum and no rules: nothing blocks or requires an update until you add it.
 */
export function seedManifest(input: NewAppInput): Record<string, unknown> {
  const platforms: Record<string, Record<string, unknown>> = {};
  const { ios, android, seed } = input;
  if (ios.enabled) {
    const p: Record<string, unknown> = {};
    if (seed.stores) {
      const url = iosStoreUrl(ios);
      if (url) p.storeUrl = url;
      if (ios.minOs.trim()) p.minOs = ios.minOs.trim();
    }
    if (seed.latest && ios.version.trim()) p.latest = ios.version.trim();
    platforms.ios = p;
  }
  if (android.enabled) {
    const p: Record<string, unknown> = {};
    if (seed.stores) {
      const url = androidStoreUrl(android);
      if (url) p.storeUrl = url;
    }
    if (seed.latest && android.version.trim()) p.latest = android.version.trim();
    platforms.android = p;
  }
  const manifest: Record<string, unknown> = { platforms };
  manifest.feedback = seed.feedback
    ? { enabled: true, email: seed.feedbackEmail, screenshot: seed.screenshot, shake: seed.shake }
    : { enabled: false };
  return manifest;
}
