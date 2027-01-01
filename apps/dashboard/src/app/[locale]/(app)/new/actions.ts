'use server';
import { getTranslations } from 'next-intl/server';
import { revalidateLocalized } from '@/i18n/server';
import { canCreateApp, PLANS, type Entitlements, type GateDecision } from '@iauti/platform-billing';
import { myAccount } from '@/lib/account';
import { appLimitMessage } from '@/lib/billing';
import { funnel } from '@/lib/observability';
import { supabaseServer } from '@/lib/supabase/server';
import type { Json } from '@/lib/database.types';
import { findApps as searchStores, lookupPlay, type FindResult, type StoreApp } from '@/lib/stores';
import { highlightSnippets } from '@iauti/platform-ui/highlight';
import { setupSnippets, type SnippetInput } from '@/lib/snippets';
import { normalize, seedManifest, validate, type Errors, type NewAppInput } from '@/lib/new-app';

/** The plan's app limit in the reader's language (the gate's own message is English). */
async function appLimitText(e: Entitlements, gate: Extract<GateDecision, { allowed: false }> | null): Promise<string> {
  const t = await getTranslations('NewApp');
  return gate ? t('appLimit', { plan: e.planName, count: gate.limit ?? 0, upgrade: PLANS[gate.upgradeTo].name }) : t('appLimitUnknown');
}

async function signedIn() {
  const supabase = await supabaseServer();
  const { data } = await supabase.auth.getUser();
  return data.user ? supabase : null;
}

/** Step 1: search the stores for what the user typed. Signed-in members only (it uses our egress). */
export async function findApps(query: string, country: string): Promise<FindResult> {
  if (!(await signedIn())) return { ok: false, error: 'signIn' };
  return searchStores(String(query ?? ''), { country: String(country ?? '').toLowerCase() });
}

/** Step 2: is the iOS bundle id also on Google Play? Quietly `null` when not, or when Play fails. */
export async function findOnPlay(pkg: string): Promise<StoreApp | null> {
  if (!(await signedIn())) return null;
  try {
    return await lookupPlay(fetch, String(pkg ?? ''));
  } catch {
    return null;
  }
}

export type SlugCheck = { slug: string; available: boolean | null };

/** Step 2: is the slug free? `null` when the check itself failed (creating will tell). */
export async function checkSlug(slug: string): Promise<SlugCheck> {
  const supabase = await signedIn();
  if (!supabase) return { slug, available: null };
  const { data, error } = await supabase.rpc('slug_available', { p_slug: slug });
  return { slug, available: error ? null : data === true };
}

export type CreateResult =
  | { ok: true; slug: string; name: string; publicKey: string }
  | { ok: false; error: string; errors?: Errors };

/** Step 3: create the project and publish its first manifest in one transaction. */
export async function createApp(input: NewAppInput): Promise<CreateResult> {
  const t = await getTranslations('NewApp');
  let clean: NewAppInput;
  try {
    clean = normalize(input);
  } catch {
    return { ok: false, error: t('incomplete') };
  }
  const errors = validate(clean);
  if (Object.keys(errors).length) return { ok: false, error: t('fixFields'), errors };
  const supabase = await signedIn();
  if (!supabase) return { ok: false, error: t('signInAgain') };
  // A friendly answer before trying; the database refuses an app over the plan anyway (PT402).
  const [{ entitlements, usage }, { data: isAdmin }] = await Promise.all([myAccount(supabase), supabase.rpc('is_admin')]);
  const gate = isAdmin === true ? null : canCreateApp(entitlements, usage.apps);
  if (gate && !gate.allowed) return { ok: false, error: await appLimitText(entitlements, gate) };
  const { data, error } = await supabase.rpc('create_app', {
    p_slug: clean.slug,
    p_name: clean.name,
    p_manifest: seedManifest(clean) as Json,
  });
  if (error || !data) {
    if (appLimitMessage(error)) {
      // The database's own limit (PT402): the same words as the gate, for this account's plan.
      const d = canCreateApp(entitlements, entitlements.apps ?? 0);
      return { ok: false, error: await appLimitText(entitlements, d.allowed ? null : d) };
    }
    const taken = error?.code === '23505' || /duplicate|unique/i.test(error?.message ?? '');
    return taken
      ? { ok: false, error: t('slugTakenNamed', { slug: clean.slug }), errors: { slug: 'taken' } }
      : { ok: false, error: error?.message ?? t('couldNotCreate') };
  }
  funnel('app_created', { platforms: [clean.ios.enabled ? 'ios' : '', clean.android.enabled ? 'android' : ''].filter(Boolean).join(',') || 'none' });
  revalidateLocalized('/', 'layout');
  return { ok: true, slug: data.slug, name: data.name, publicKey: data.public_key };
}

/** The Done step's setup snippets with syntax colours (highlighting runs on the server only). */
export async function highlightSetup(input: SnippetInput) {
  return highlightSnippets(setupSnippets(input));
}
