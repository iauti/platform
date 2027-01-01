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

/** A row of the Billing page's usage table; the page words it in the reader's language. */
export type UsageId = 'apps' | 'installs' | 'screenshots' | 'history' | 'team' | 'push';

export interface UsageRow {
  id: UsageId;
  /** What is used: apps, installs, members besides the owner (0 for yes/no features). */
  used: number;
  /** What the plan includes: a count (null = unlimited), the history in days; null for yes/no features. */
  limit: number | null;
  /** The feature is part of the plan (screenshots, team members, IAUTI Cloud push). */
  included: boolean;
  level: UsageLevel;
  /** 0..1 for a bar; null for a yes/no feature. */
  share: number | null;
}

/** The Billing page's table: what the plan includes and how much is used. */
export function usageRows(e: Entitlements, u: Usage): UsageRow[] {
  const installs = installUsage(e, u.activeInstalls);
  const appsLevel: UsageLevel = e.apps !== null && u.apps > e.apps ? 'over' : e.apps !== null && u.apps >= e.apps ? 'near' : 'ok';
  return [
    { id: 'apps', used: u.apps, limit: e.apps, included: true, level: appsLevel, share: e.apps ? Math.min(u.apps / e.apps, 1) : null },
    { id: 'installs', used: installs.used, limit: installs.limit, included: true, level: installs.level, share: Math.min(installs.ratio, 1) },
    { id: 'screenshots', used: 0, limit: null, included: e.screenshots, level: 'ok', share: null },
    { id: 'history', used: 0, limit: e.historyDays, included: true, level: 'ok', share: null },
    { id: 'team', used: u.extraMembers, limit: null, included: e.teamMembers, level: !e.teamMembers && u.extraMembers > 0 ? 'over' : 'ok', share: null },
    { id: 'push', used: 0, limit: null, included: e.cloudPush, level: 'ok', share: null },
  ];
}

/** "22 Jan 2027", "22. Jan. 2027": a day in the reader's language (UTC). */
export const shortDate = (iso: string | Date, locale = 'en') =>
  new Date(iso).toLocaleDateString(locale === 'en' ? 'en-GB' : locale, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

const day = (d: Date) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

/**
 * The banner over every project page when installs near or pass the plan. Over the limit a grace
 * runs (INSTALL_CAP); past it screenshots and IAUTI Cloud push pause (state.capped, from the
 * database). Update checks and feedback never stop. Studio's answer is a quote, not an upgrade.
 */
/**
 * What the install banner says, for the dashboard to translate (`Projects.installWarning.<key>`):
 * counts and plan names as values, `capsAt` an ISO day, `more` the sentence after it.
 */
export type InstallWarningMessage =
  | { key: 'near' | 'overSoft'; plan: string; used: number; limit: number }
  | { key: 'overGrace'; plan: string; used: number; limit: number; capsAt: string | null; more: 'quote' | 'upgrade' }
  | { key: 'over'; plan: string; more: 'quote' | 'upgrade' }
  | { key: 'capped'; plan: string; limit: number; upgradeTo: string | null };

export function installWarning(e: Entitlements, activeInstalls: number, state: InstallState = installStateFrom(null), now: Date = new Date()): { tone: 'warn' | 'danger'; text: string; contact: boolean; message: InstallWarningMessage } | null {
  const u = installUsage(e, activeInstalls);
  const top = e.plan === 'studio';
  const contact = top && (u.level === 'over' || state.capped);
  const moreKey = top ? ('quote' as const) : ('upgrade' as const);
  const more = top ? ` Need more? Write to ${COMPANY.email} for a quote.` : ' Upgrade to resume.';
  if (state.capped) {
    const gate = canUseCloudPush(e);
    if (gate.allowed || gate.reason !== 'install_cap') {
      return { tone: 'danger', text: gate.allowed ? `Your apps are over the ${e.planName} install limit.${more}` : gate.message, contact, message: { key: 'over', plan: e.planName, more: moreKey } };
    }
    const upgradeTo = gate.upgradeTo === e.plan ? null : (PLANS[gate.upgradeTo]?.name ?? gate.upgradeTo);
    return { tone: 'danger', text: gate.message, contact, message: { key: 'capped', plan: e.planName, limit: e.monthlyActiveInstalls, upgradeTo } };
  }
  if (u.level === 'ok') return null;
  const counts = { plan: e.planName, used: u.used, limit: u.limit };
  if (u.level === 'near') return { tone: 'warn', text: `Your apps had ${num(u.used)} of ${num(u.limit)} monthly active installs included in ${e.planName}.`, contact: false, message: { key: 'near', ...counts } };
  const pauses = e.screenshots || e.cloudPush;
  if (!pauses) return { tone: 'danger', text: `Your apps had ${num(u.used)} monthly active installs; ${e.planName} includes ${num(u.limit)}. Nothing stops, but please upgrade.`, contact: false, message: { key: 'overSoft', ...counts } };
  const { capsAt } = installCap(e, state.counted || u.used, state.overSince, now);
  const when = capsAt ? `on ${day(capsAt)}` : 'in 7 days';
  return {
    tone: 'danger',
    text: `Your apps had ${num(u.used)} monthly active installs; ${e.planName} includes ${num(u.limit)}. Update checks and feedback keep working; screenshots and IAUTI Cloud push pause ${when} unless you are back under the limit.${more}`,
    contact,
    message: { key: 'overGrace', ...counts, capsAt: capsAt ? capsAt.toISOString() : null, more: moreKey },
  };
}

/**
 * The subscription waits for the owner (failed or missing payment, paused): the billing page
 * offers the customer portal, not a second checkout (the billing function refuses one anyway).
 */
export const needsAttention = (a: Pick<AccountRow, 'subscription_status'> | null | undefined): boolean =>
  Boolean(a?.subscription_status && ATTENTION_STATUSES.includes(a.subscription_status as SubscriptionStatus));

/** Which sentence the plan card shows (Billing.status.<key>), with its plan names and date. */
export type StatusKey = 'free' | 'pastDue' | 'unpaid' | 'incomplete' | 'paused' | 'cancelling' | 'trial' | 'renews' | 'paid';

export interface BillingStatus {
  key: StatusKey;
  /** The plan the account is on now. */
  plan: string;
  /** The plan the subscription is for (unpaid, incomplete, paused: the account reads as Free meanwhile). */
  paid: string;
  /** The end of the current period (ISO), when the sentence names it. */
  end: string | null;
}

export function billingStatus(a: AccountRow | null): BillingStatus {
  const plan = (a && PLANS[a.plan as PlanId]?.name) ?? 'Free';
  const paid = PLANS[priceFor(a?.price_lookup_key ?? null)?.plan.id ?? 'pro'].name;
  const end = a?.current_period_end ?? null;
  const is = (key: StatusKey, withEnd = false): BillingStatus => ({ key, plan, paid, end: withEnd ? end : null });
  if (!a) return is('free');
  if (a.subscription_status === 'past_due') return is('pastDue');
  if (a.subscription_status === 'unpaid') return is('unpaid');
  if (a.subscription_status === 'incomplete') return is('incomplete');
  if (a.subscription_status === 'paused') return is('paused');
  if (a.cancel_at_period_end && end) return is('cancelling', true);
  if (a.subscription_status === 'trialing' && end) return is('trial', true);
  if (a.plan !== 'free' && isPlanId(a.plan) && end) return is('renews', true);
  if (a.plan !== 'free' && isPlanId(a.plan)) return is('paid');
  return is('free');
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

/** Why a Checkout or portal call failed: the page words it (Billing.errors.<code>). */
export const BILLING_ERRORS = ['signIn', 'alreadyOnPlan', 'unknownPlan', 'noSubscription', 'needsAttention', 'priceNotFound', 'notConfigured', 'unreachable', 'unavailable'] as const;
export type BillingError = (typeof BILLING_ERRORS)[number];
export const isBillingError = (v: unknown): v is BillingError => typeof v === 'string' && (BILLING_ERRORS as readonly string[]).includes(v);

export type BillingCall = { ok: true; url: string } | { ok: false; error: BillingError };

/** The billing function's error codes. */
const ERRORS: Record<string, BillingError> = {
  'sign in first': 'signIn',
  already_on_plan: 'alreadyOnPlan',
  unknown_plan: 'unknownPlan',
  'no subscription yet: upgrade first': 'noSubscription',
  subscription_needs_attention: 'needsAttention',
  price_not_found: 'priceNotFound',
  not_configured: 'notConfigured',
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
    return { ok: false, error: 'unreachable' };
  }
  const json = (await res.json().catch(() => ({}))) as { url?: unknown; error?: unknown };
  if (res.ok && typeof json.url === 'string' && /^https:\/\//.test(json.url)) return { ok: true, url: json.url };
  const code = typeof json.error === 'string' ? json.error : '';
  return { ok: false, error: ERRORS[code] ?? 'unavailable' };
}
