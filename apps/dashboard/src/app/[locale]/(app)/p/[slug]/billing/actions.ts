'use server';
import { redirect } from 'next/navigation';
import { getLocale } from 'next-intl/server';
import { redirect as localRedirect } from '@/i18n/navigation';
import { routing } from '@/i18n/routing';
import { callBilling } from '@/lib/billing';
import { callWithdraw } from '@/lib/withdrawal';
import { supabaseEnv } from '@/lib/supabase/env';
import { funnel } from '@/lib/observability';
import { supabaseServer } from '@/lib/supabase/server';

const SLUG = /^[a-z0-9][a-z0-9-]{1,62}$/;

/** Calls the billing edge function as the signed-in user, then sends the browser to Stripe. */
async function go(route: 'checkout' | 'portal', form: FormData, extra: Record<string, unknown> = {}) {
  const slug = String(form.get('slug') ?? '');
  const back = SLUG.test(slug) ? `/p/${slug}/billing` : '/dashboard';
  const supabase = await supabaseServer();
  // The access token is only forwarded; the edge function verifies it with Supabase Auth.
  const { data } = await supabase.auth.getSession();
  if (!data.session) localRedirect({ locale: await getLocale(), href: `/login?next=${encodeURIComponent(back)}` });
  const { url: supabaseUrl, key } = supabaseEnv();
  const locale = await getLocale();
  // Stripe sends the browser back to the page in the language it left from.
  const returnPath = `${locale === routing.defaultLocale ? '' : `/${locale}`}${back}`;
  const result = await callBilling(route, { ...extra, returnPath }, { supabaseUrl, anonKey: key, accessToken: data.session.access_token });
  if (result.ok && route === 'checkout') funnel('checkout_started', { plan: String(extra.plan ?? ''), interval: String(extra.interval ?? '') });
  // Checkout is Stripe's page: a plain redirect, no language prefix.
  if (result.ok) redirect(result.url);
  // A code, worded by the billing page (Billing.errors.<code>).
  localRedirect({ locale, href: `${back}?error=${result.error}` });
}

export async function upgrade(form: FormData) {
  const plan = form.get('plan');
  await go('checkout', form, {
    interval: form.get('interval') === 'year' ? 'year' : 'month',
    // The billing function checks the plan; anything else is refused there.
    plan: typeof plan === 'string' && plan ? plan.slice(0, 20) : 'pro',
  });
}

export async function manageBilling(form: FormData) {
  await go('portal', form);
}

/** The final "Confirm withdrawal": the billing function cancels, refunds and mails the confirmation. */
export async function withdraw(form: FormData) {
  const slug = String(form.get('slug') ?? '');
  const back = SLUG.test(slug) ? `/p/${slug}/billing` : '/dashboard';
  const supabase = await supabaseServer();
  const { data } = await supabase.auth.getSession();
  if (!data.session) localRedirect({ locale: await getLocale(), href: `/login?next=${encodeURIComponent(`${back}/withdraw`)}` });
  const { url: supabaseUrl, key } = supabaseEnv();
  const result = await callWithdraw(
    { name: String(form.get('name') ?? '').slice(0, 300), email: String(form.get('email') ?? '').slice(0, 400) },
    { supabaseUrl, anonKey: key, accessToken: data.session.access_token },
  );
  if (result.ok) funnel('withdrawal_confirmed');
  localRedirect({ locale: await getLocale(), href: result.ok ? `${back}?withdrawn=1` : `${back}/withdraw?error=${result.error}` });
}
