'use server';
import { revalidateLocalized } from '@/i18n/server';
import { canCreateApp } from '@iauti/platform-billing';
import { myAccount } from '@/lib/account';
import { appLimitMessage } from '@/lib/billing';
import { funnel } from '@/lib/observability';
import { supabaseServer } from '@/lib/supabase/server';
import type { Json } from '@/lib/database.types';
import { findApps as searchStores, lookupPlay, type FindResult, type StoreApp } from '@/lib/stores';
import { normalize, seedManifest, validate, type Errors, type NewAppInput } from '@/lib/new-app';

async function signedIn() {
  const supabase = await supabaseServer();
  const { data } = await supabase.auth.getUser();
  return data.user ? supabase : null;
}

/** Step 1: search the stores for what the user typed. Signed-in members only (it uses our egress). */
export async function findApps(query: string, country: string): Promise<FindResult> {
  if (!(await signedIn())) return { ok: false, error: 'Sign in again.' };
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
  let clean: NewAppInput;
  try {
    clean = normalize(input);
  } catch {
    return { ok: false, error: 'That form did not arrive complete; reload and try again.' };
  }
  const errors = validate(clean);
  if (Object.keys(errors).length) return { ok: false, error: 'Fix the highlighted fields.', errors };
  const supabase = await signedIn();
  if (!supabase) return { ok: false, error: 'Sign in again.' };
  // A friendly answer before trying; the database refuses an app over the plan anyway (PT402).
  const [{ entitlements, usage }, { data: isAdmin }] = await Promise.all([myAccount(supabase), supabase.rpc('is_admin')]);
  const gate = isAdmin === true ? null : canCreateApp(entitlements, usage.apps);
  if (gate && !gate.allowed) return { ok: false, error: gate.message };
  const { data, error } = await supabase.rpc('create_app', {
    p_slug: clean.slug,
    p_name: clean.name,
    p_manifest: seedManifest(clean) as Json,
  });
  if (error || !data) {
    const limit = appLimitMessage(error);
    if (limit) return { ok: false, error: limit };
    const taken = error?.code === '23505' || /duplicate|unique/i.test(error?.message ?? '');
    return taken
      ? { ok: false, error: `The slug “${clean.slug}” is taken.`, errors: { slug: 'Taken: pick another.' } }
      : { ok: false, error: error?.message ?? 'Could not create the project.' };
  }
  funnel('app_created', { platforms: [clean.ios.enabled ? 'ios' : '', clean.android.enabled ? 'android' : ''].filter(Boolean).join(',') || 'none' });
  revalidateLocalized('/', 'layout');
  return { ok: true, slug: data.slug, name: data.name, publicKey: data.public_key };
}
