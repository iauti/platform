/**
 * What the dashboard says about plans and limits. The decisions come from
 * @iauti/platform-billing (the same functions the API enforces with); this file turns them into
 * rows and messages, and talks to the billing edge function.
 */
import { ATTENTION_STATUSES, PLANS, canCreateApp, canUseCloudPush, entitlements, installCap, installUsage, isPlanId, priceFor, type Entitlements, type PlanId, type SubscriptionStatus, type UsageLevel } from '@iauti/platform-billing';
import { num } from './format';
import { COMPANY } from './legal';

export interface AccountRow {
  id: string;
  owner_id: string;
  plan: string;
  subscription_status: string | null;
  current_period_end: string | null;
  cancel_at_period_end: boolean;
  /** The account has a Stripe customer: the owner can open the customer portal. */
  has_billing: boolean;
  price_lookup_key: string | null;
  /** When the current subscription started: the 14-day withdrawal window (lib/withdrawal). */
  subscription_started_at: string | null;
}

export interface Usage {
  apps: number;
  activeInstalls: number;
  extraMembers: number;
}

export const usageFrom = (row: { apps?: number | null; active_installs?: number | null; extra_members?: number | null } | null | undefined): Usage => ({
  apps: Number(row?.apps ?? 0),
  activeInstalls: Number(row?.active_installs ?? 0),
  extraMembers: Number(row?.extra_members ?? 0),
});

/** ops.account_install_state: the daily count, since when it is over the limit, and the cap. */
export interface InstallState {
  counted: number;
  overSince: string | null;
  capped: boolean;
}

export const installStateFrom = (row: { installs_counted?: number | null; installs_over_since?: string | null; installs_capped?: boolean | null } | null | undefined): InstallState => ({
  counted: Number(row?.installs_counted ?? 0),
  overSince: row?.installs_over_since ?? null,
  capped: Boolean(row?.installs_capped),
});

export interface UsageRow {
  label: string;
  value: string;
  limit: string;
  level: UsageLevel;
  /** 0..1 for a bar; null for a yes/no feature. */
  share: number | null;
}

/** The Billing page's table: what the plan includes and how much is used. */
export function usageRows(e: Entitlements, u: Usage): UsageRow[] {
  const installs = installUsage(e, u.activeInstalls);
  const appsLevel: UsageLevel = e.apps !== null && u.apps > e.apps ? 'over' : e.apps !== null && u.apps >= e.apps ? 'near' : 'ok';
  return [
    { label: 'Apps', value: num(u.apps), limit: e.apps === null ? 'Unlimited' : num(e.apps), level: appsLevel, share: e.apps ? Math.min(u.apps / e.apps, 1) : null },
    { label: 'Monthly active installs', value: num(installs.used), limit: num(installs.limit), level: installs.level, share: Math.min(installs.ratio, 1) },
    { label: 'Screenshots with feedback', value: e.screenshots ? 'Included' : 'Not included', limit: '', level: 'ok', share: null },
    { label: 'History', value: `${num(e.historyDays)} days`, limit: '', level: 'ok', share: null },
    {
      label: 'Team members',
      value: e.teamMembers ? `${num(u.extraMembers)} besides the owner` : 'Owner only',
      limit: '',
      level: !e.teamMembers && u.extraMembers > 0 ? 'over' : 'ok',
      share: null,
    },
    { label: 'Push reminders', value: e.cloudPush ? 'IAUTI Cloud delivery' : 'Your own provider', limit: '', level: 'ok', share: null },
  ];
}

const day = (d: Date) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

/**
 * The banner over every project page when installs near or pass the plan. Over the limit a grace
 * runs (INSTALL_CAP); past it screenshots and IAUTI Cloud push pause (state.capped, from the
 * database). Update checks and feedback never stop. Studio's answer is a quote, not an upgrade.
 */
export function installWarning(e: Entitlements, activeInstalls: number, state: InstallState = installStateFrom(null), now: Date = new Date()): { tone: 'warn' | 'danger'; text: string; contact: boolean } | null {
  const u = installUsage(e, activeInstalls);
  const top = e.plan === 'studio';
  const contact = top && (u.level === 'over' || state.capped);
  const more = top ? ` Need more? Write to ${COMPANY.email} for a quote.` : ' Upgrade to resume.';
  if (state.capped) {
    const gate = canUseCloudPush(e);
    return { tone: 'danger', text: gate.allowed ? `Your apps are over the ${e.planName} install limit.${more}` : gate.message, contact };
  }
  if (u.level === 'ok') return null;
  if (u.level === 'near') return { tone: 'warn', text: `Your apps had ${num(u.used)} of ${num(u.limit)} monthly active installs included in ${e.planName}.`, contact: false };
  const pauses = e.screenshots || e.cloudPush;
  if (!pauses) return { tone: 'danger', text: `Your apps had ${num(u.used)} monthly active installs; ${e.planName} includes ${num(u.limit)}. Nothing stops, but please upgrade.`, contact: false };
  const { capsAt } = installCap(e, state.counted || u.used, state.overSince, now);
  const when = capsAt ? `on ${day(capsAt)}` : 'in 7 days';
  return {
    tone: 'danger',
    text: `Your apps had ${num(u.used)} monthly active installs; ${e.planName} includes ${num(u.limit)}. Update checks and feedback keep working; screenshots and IAUTI Cloud push pause ${when} unless you are back under the limit.${more}`,
    contact,
  };
}

/**
 * The subscription waits for the owner (failed or missing payment, paused): the billing page
 * offers the customer portal, not a second checkout (the billing function refuses one anyway).
 */
export const needsAttention = (a: Pick<AccountRow, 'subscription_status'> | null | undefined): boolean =>
  Boolean(a?.subscription_status && ATTENTION_STATUSES.includes(a.subscription_status as SubscriptionStatus));

export function statusLine(a: AccountRow | null): string {
  if (!a) return 'Free plan.';
  const plan = PLANS[a.plan as PlanId]?.name ?? 'Free';
  const end = a.current_period_end ? new Date(a.current_period_end).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : null;
  if (a.subscription_status === 'past_due') return `${plan}: the last payment failed. Stripe retries; update the card to keep ${plan}.`;
  const paid = PLANS[priceFor(a.price_lookup_key)?.plan.id ?? 'pro'].name;
  if (a.subscription_status === 'unpaid') return `Free for now: the ${paid} subscription is unpaid. Pay the open invoice in Manage billing to turn ${paid} back on.`;
  if (a.subscription_status === 'incomplete') return `Free for now: the first ${paid} payment is not complete. Finish it in Manage billing.`;
  if (a.subscription_status === 'paused') return `Free for now: the ${paid} subscription is paused. Resume it in Manage billing.`;
  if (a.cancel_at_period_end && end) return `${plan} until ${end}, then Free.`;
  if (a.subscription_status === 'trialing' && end) return `${plan} trial until ${end}.`;
  if (a.plan !== 'free' && isPlanId(a.plan) && end) return `${plan}, renews ${end}.`;
  if (a.plan !== 'free' && isPlanId(a.plan)) return `${plan}.`;
  return 'Free plan.';
}

export const entitlementsOf = (a: { plan: string } | null | undefined, state?: Pick<InstallState, 'capped'>) =>
  entitlements(a?.plan ?? 'free', { installsCapped: state?.capped ?? false });

/** A PT402 from create_app (the database's app limit) as the wizard's message. */
export function appLimitMessage(error: { code?: string; message?: string } | null | undefined): string | null {
  if (!error) return null;
  if (error.code === 'PT402' || /app_limit/.test(error.message ?? '')) {
    // "app_limit: the Indie plan includes 3 app(s)": the same message the gate gives.
    const plan = /the (\w+) plan includes/.exec(error.message ?? '')?.[1]?.toLowerCase();
    if (isPlanId(plan)) {
      const e = entitlements(plan);
      const d = canCreateApp(e, e.apps ?? 0);
      if (!d.allowed) return d.message;
    }
    return 'Your plan includes no more apps. Upgrade on the Billing page to add more.';
  }
  return null;
}

export type BillingCall = { ok: true; url: string } | { ok: false; error: string };

const ERRORS: Record<string, string> = {
  'sign in first': 'Sign in again.',
  already_on_plan: 'You are on this plan already.',
  unknown_plan: 'That plan cannot be bought.',
  'no subscription yet: upgrade first': 'There is no subscription to manage yet.',
  subscription_needs_attention: 'Your subscription has an open payment. Contact support@iautilabs.com to sort it out.',
  price_not_found: 'Billing is not set up yet (no Stripe price). Try again later.',
  not_configured: 'Billing is not set up yet. Try again later.',
};

/** POST to the billing edge function as the signed-in user. */
export async function callBilling(
  route: 'checkout' | 'portal',
  body: Record<string, unknown>,
  { supabaseUrl, anonKey, accessToken, fetch: doFetch = fetch }: { supabaseUrl: string; anonKey: string; accessToken: string; fetch?: typeof fetch },
): Promise<BillingCall> {
  let res: Response;
  try {
    res = await doFetch(`${supabaseUrl.replace(/\/$/, '')}/functions/v1/billing/${route}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${accessToken}`, apikey: anonKey, 'content-type': 'application/json' },
      body: JSON.stringify(body),
      cache: 'no-store',
    });
  } catch {
    return { ok: false, error: 'Could not reach billing. Try again.' };
  }
  const json = (await res.json().catch(() => ({}))) as { url?: unknown; error?: unknown };
  if (res.ok && typeof json.url === 'string' && /^https:\/\//.test(json.url)) return { ok: true, url: json.url };
  const code = typeof json.error === 'string' ? json.error : '';
  return { ok: false, error: ERRORS[code] ?? 'Billing is unavailable right now. Try again.' };
}
