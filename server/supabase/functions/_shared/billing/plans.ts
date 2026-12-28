// Generated from packages/billing/src/plans.ts by scripts/vendor-server-modules.mjs. Do not edit: change the package and re-run it.
/**
 * The plan catalogue, defined once. The API (edge functions), the dashboard and the database
 * mirror (`ops.plan_app_limit` in the migrations, checked by test/sql-mirror.test.ts) all read it.
 *
 * Prices are Stripe lookup keys, not price ids: create a price with the key in Stripe and the
 * code finds it. Amounts live in Stripe only; Checkout shows them.
 */

export type PlanId = 'free' | 'indie' | 'pro' | 'studio';
export type BillingInterval = 'month' | 'year';

export interface PlanLimits {
  /** Projects (apps) one account may own. `null` = unlimited. */
  apps: number | null;
  /**
   * Monthly active installs across the account's apps (installs seen in the last 30 days).
   * A soft limit: the dashboard warns, the API keeps accepting data.
   */
  monthlyActiveInstalls: number;
  /** Screenshots attached to feedback reports are stored. */
  screenshots: boolean;
  /** How far back the dashboard shows feedback and version history, in days. */
  historyDays: number;
  /** Members besides the owner may be added to the account's projects. */
  teamMembers: boolean;
  /**
   * Update reminders by push. Every plan picks the audience and sends by hand through the
   * customer's own provider (a signed webhook, OneSignal). This adds IAUTI Cloud delivery: APNs,
   * FCM and Expo sent by the platform, automatic reminders and delivery stats.
   */
  cloudPush: boolean;
}

export interface PlanPrice {
  interval: BillingInterval;
  currency: 'eur';
  /** The Stripe price's lookup_key. */
  lookupKey: string;
}

export interface Plan {
  id: PlanId;
  name: string;
  tagline: string;
  limits: PlanLimits;
  prices: readonly PlanPrice[];
}

export const PLANS: Readonly<Record<PlanId, Plan>> = {
  free: {
    id: 'free',
    name: 'Free',
    tagline: 'One app, to try everything.',
    limits: { apps: 1, monthlyActiveInstalls: 1_000, screenshots: false, historyDays: 30, teamMembers: false, cloudPush: false },
    prices: [],
  },
  indie: {
    id: 'indie',
    name: 'Indie',
    tagline: 'A few apps of your own.',
    limits: { apps: 3, monthlyActiveInstalls: 5_000, screenshots: true, historyDays: 90, teamMembers: false, cloudPush: true },
    prices: [
      { interval: 'month', currency: 'eur', lookupKey: 'indie_monthly_eur' },
      { interval: 'year', currency: 'eur', lookupKey: 'indie_yearly_eur' },
    ],
  },
  pro: {
    id: 'pro',
    name: 'Pro',
    tagline: 'All your apps, with your team.',
    limits: { apps: null, monthlyActiveInstalls: 25_000, screenshots: true, historyDays: 365, teamMembers: true, cloudPush: true },
    prices: [
      { interval: 'month', currency: 'eur', lookupKey: 'pro_monthly_eur' },
      { interval: 'year', currency: 'eur', lookupKey: 'pro_yearly_eur' },
    ],
  },
  studio: {
    id: 'studio',
    name: 'Studio',
    tagline: 'Apps with a large audience, or many clients.',
    limits: { apps: null, monthlyActiveInstalls: 100_000, screenshots: true, historyDays: 365, teamMembers: true, cloudPush: true },
    prices: [
      { interval: 'month', currency: 'eur', lookupKey: 'studio_monthly_eur' },
      { interval: 'year', currency: 'eur', lookupKey: 'studio_yearly_eur' },
    ],
  },
};

/**
 * Studio above its included installs: each extra block, added to the subscription by us after
 * telling the owner by email (terms §3). Not a plan; a second item on the Studio subscription.
 */
export const STUDIO_EXTRA_INSTALLS = { installs: 25_000, lookupKey: 'studio_extra_25k_monthly_eur' } as const;

/** Cheapest first: the order the dashboard shows and upgrades go in. */
export const PLAN_IDS = Object.keys(PLANS) as PlanId[];
export const PAID_PLAN_IDS = PLAN_IDS.filter((id) => PLANS[id].prices.length > 0);

export const isPaidPlanId = (value: unknown): value is PlanId => isPlanId(value) && PLANS[value].prices.length > 0;

/** The plans above `plan`, cheapest first. */
export const plansAbove = (plan: PlanId): PlanId[] => PLAN_IDS.slice(PLAN_IDS.indexOf(plan) + 1);
export const DEFAULT_PLAN: PlanId = 'free';

export const isPlanId = (value: unknown): value is PlanId => typeof value === 'string' && value in PLANS;

/** A stored plan value, read leniently: anything unknown is the default (Free). */
export const planOf = (value: unknown): Plan => PLANS[isPlanId(value) ? value : DEFAULT_PLAN];

/** Every lookup key the catalogue sells. */
export const lookupKeys = (): string[] => PLAN_IDS.flatMap((id) => PLANS[id].prices.map((p) => p.lookupKey));

/** The plan and interval a lookup key sells, or null for a key that is not in the catalogue. */
export function priceFor(lookupKey: string | null | undefined): { plan: Plan; price: PlanPrice } | null {
  if (!lookupKey) return null;
  for (const id of PLAN_IDS) {
    const price = PLANS[id].prices.find((p) => p.lookupKey === lookupKey);
    if (price) return { plan: PLANS[id], price };
  }
  return null;
}

/**
 * Lookup keys can be renamed per deployment (STRIPE_PRICE_PRO_MONTHLY, STRIPE_PRICE_INDIE_YEARLY, …);
 * this maps the catalogue's key to the configured one and back.
 */
export interface LookupKeyOverrides {
  indie_monthly_eur?: string;
  indie_yearly_eur?: string;
  pro_monthly_eur?: string;
  pro_yearly_eur?: string;
  studio_monthly_eur?: string;
  studio_yearly_eur?: string;
}

export function resolveLookupKey(catalogueKey: string, overrides: LookupKeyOverrides = {}): string {
  return (overrides as Record<string, string | undefined>)[catalogueKey] || catalogueKey;
}

export function catalogueKeyFor(configuredKey: string | null | undefined, overrides: LookupKeyOverrides = {}): string | null {
  if (!configuredKey) return null;
  const entry = Object.entries(overrides).find(([, v]) => v === configuredKey);
  return entry ? entry[0] : configuredKey;
}
