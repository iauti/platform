'use server';
import { redirect } from 'next/navigation';
import { callBilling } from '@/lib/billing';
import { supabaseEnv } from '@/lib/supabase/env';
import { supabaseServer } from '@/lib/supabase/server';

const SLUG = /^[a-z0-9][a-z0-9-]{1,62}$/;

/** Calls the billing edge function as the signed-in user, then sends the browser to Stripe. */
async function go(route: 'checkout' | 'portal', form: FormData, extra: Record<string, unknown> = {}) {
  const slug = String(form.get('slug') ?? '');
  const back = SLUG.test(slug) ? `/p/${slug}/billing` : '/';
  const supabase = await supabaseServer();
  // The access token is only forwarded; the edge function verifies it with Supabase Auth.
  const { data } = await supabase.auth.getSession();
  if (!data.session) redirect(`/login?next=${encodeURIComponent(back)}`);
  const { url: supabaseUrl, key } = supabaseEnv();
  const result = await callBilling(route, { ...extra, returnPath: back }, { supabaseUrl, anonKey: key, accessToken: data.session.access_token });
  redirect(result.ok ? result.url : `${back}?error=${encodeURIComponent(result.error)}`);
}

export async function upgrade(form: FormData) {
  await go('checkout', form, { interval: form.get('interval') === 'year' ? 'year' : 'month' });
}

export async function manageBilling(form: FormData) {
  await go('portal', form);
}
