import { describe, expect, it } from 'vitest';
import {
  INSTALL_CAP,
  PLANS,
  installCap,
  canAddMember,
  canUseCloudPush,
  canAttachScreenshots,
  canCreateApp,
  feedbackAttachments,
  catalogueKeyFor,
  entitlements,
  historyWindow,
  inHistory,
  installUsage,
  lookupKeys,
  PAID_PLAN_IDS,
  PLAN_IDS,
  isPaidPlanId,
  plansAbove,
  planForSubscription,
  planOf,
  priceFor,
  resolveLookupKey,
} from '../src';

describe('catalogue', () => {
  it('Free: 1 app, 1,000 installs, no screenshots, 30 days, no team, own push provider', () => {
    expect(PLANS.free.limits).toEqual({ apps: 1, monthlyActiveInstalls: 1000, screenshots: false, historyDays: 30, teamMembers: false, cloudPush: false });
    expect(PLANS.free.prices).toEqual([]);
  });
  it('Pro: unlimited apps, 25,000 installs, screenshots, a year, team, cloud push; EUR monthly and yearly by lookup key', () => {
    expect(PLANS.pro.limits).toEqual({ apps: null, monthlyActiveInstalls: 25000, screenshots: true, historyDays: 365, teamMembers: true, cloudPush: true });
    expect(PLANS.pro.prices.map((p) => [p.interval, p.currency, p.lookupKey])).toEqual([
      ['month', 'eur', 'pro_monthly_eur'],
      ['year', 'eur', 'pro_yearly_eur'],
    ]);
  });
  it('Indie: 3 apps, 5,000 installs, screenshots, 90 days, owner only, cloud push', () => {
    expect(PLANS.indie.limits).toEqual({ apps: 3, monthlyActiveInstalls: 5000, screenshots: true, historyDays: 90, teamMembers: false, cloudPush: true });
    expect(PLANS.indie.prices.map((p) => p.lookupKey)).toEqual(['indie_monthly_eur', 'indie_yearly_eur']);
  });
  it('Studio: Pro with 100,000 installs', () => {
    expect(PLANS.studio.limits).toEqual({ ...PLANS.pro.limits, monthlyActiveInstalls: 100000 });
    expect(PLANS.studio.prices.map((p) => p.lookupKey)).toEqual(['studio_monthly_eur', 'studio_yearly_eur']);
  });
  it('plans go cheapest first and every paid one sells monthly and yearly', () => {
    expect(PLAN_IDS).toEqual(['free', 'indie', 'pro', 'studio']);
    expect(PAID_PLAN_IDS).toEqual(['indie', 'pro', 'studio']);
    expect(plansAbove('indie')).toEqual(['pro', 'studio']);
    expect(lookupKeys()).toEqual(['indie_monthly_eur', 'indie_yearly_eur', 'pro_monthly_eur', 'pro_yearly_eur', 'studio_monthly_eur', 'studio_yearly_eur']);
    expect(isPaidPlanId('free')).toBe(false);
    expect(isPaidPlanId('studio')).toBe(true);
    expect(priceFor('custom_addon_monthly_eur')).toBeNull();
  });
  it('reads unknown plan values as Free', () => {
    expect(planOf('enterprise').id).toBe('free');
    expect(entitlements(null).plan).toBe('free');
    expect(entitlements('pro').planName).toBe('Pro');
  });
  it('maps lookup keys to plans, and configured keys back to catalogue keys', () => {
    expect(priceFor('pro_yearly_eur')?.price.interval).toBe('year');
    expect(priceFor('nope')).toBeNull();
    const overrides = { pro_monthly_eur: 'pro_m_2027' };
    expect(resolveLookupKey('pro_monthly_eur', overrides)).toBe('pro_m_2027');
    expect(resolveLookupKey('pro_yearly_eur', overrides)).toBe('pro_yearly_eur');
    expect(catalogueKeyFor('pro_m_2027', overrides)).toBe('pro_monthly_eur');
    expect(catalogueKeyFor('pro_yearly_eur', overrides)).toBe('pro_yearly_eur');
  });
});

describe('gates', () => {
  const free = entitlements('free');
  const pro = entitlements('pro');

  it('app creation: Free allows the first app only', () => {
    expect(canCreateApp(free, 0)).toEqual({ allowed: true });
    const d = canCreateApp(free, 1);
    expect(d).toMatchObject({ allowed: false, reason: 'app_limit', limit: 1, upgradeTo: 'indie' });
    expect(d.allowed === false && d.message).toMatch(/includes 1 app\b.*Upgrade to Indie/);
    expect(canCreateApp(pro, 500)).toEqual({ allowed: true });
    const indie = entitlements('indie');
    expect(canCreateApp(indie, 2)).toEqual({ allowed: true });
    expect(canCreateApp(indie, 3)).toMatchObject({ allowed: false, limit: 3, upgradeTo: 'pro' });
    // An account already past Indie's apps (a downgrade) is sent past Indie.
    expect(canCreateApp(free, 5)).toMatchObject({ upgradeTo: 'pro' });
  });
  it('screenshots: Indie and up', () => {
    expect(canAttachScreenshots(free)).toMatchObject({ allowed: false, reason: 'screenshots' });
    expect(canAttachScreenshots(pro)).toEqual({ allowed: true });
  });
  it('feedback attachments: Free keeps the report and drops them', () => {
    expect(feedbackAttachments(free, [1, 2])).toEqual({ keep: [], dropped: 2 });
    expect(feedbackAttachments(pro, [1, 2])).toEqual({ keep: [1, 2], dropped: 0 });
    expect(feedbackAttachments(free, undefined)).toEqual({ keep: [], dropped: 0 });
  });
  it('team members: Free has the owner only', () => {
    expect(canAddMember(free, 0)).toEqual({ allowed: true });
    expect(canAddMember(free, 1)).toMatchObject({ allowed: false, reason: 'team_members' });
    expect(canAddMember(pro, 10)).toEqual({ allowed: true });
    expect(canAddMember(entitlements('indie'), 1)).toMatchObject({ allowed: false, upgradeTo: 'pro' });
  });
  it('cloud push: Indie and up', () => {
    const d = canUseCloudPush(free);
    expect(d).toMatchObject({ allowed: false, reason: 'cloud_push', upgradeTo: 'indie' });
    expect(d.allowed === false && d.message).toMatch(/webhook or OneSignal/);
    expect(canUseCloudPush(pro)).toEqual({ allowed: true });
  });
  it('history window: clamps to the plan', () => {
    const now = new Date('2026-12-22T12:00:00Z');
    expect(historyWindow(free, 90, now)).toEqual({ days: 30, clamped: true, since: new Date('2026-11-22T12:00:00Z') });
    expect(historyWindow(free, 7, now)).toMatchObject({ days: 7, clamped: false });
    expect(historyWindow(pro, 90, now)).toMatchObject({ days: 90, clamped: false });
    expect(historyWindow(free, NaN, now).days).toBe(30);
    expect(inHistory(free, '2026-11-23T00:00:00Z', now)).toBe(true);
    expect(inHistory(free, '2026-11-01T00:00:00Z', now)).toBe(false);
    expect(inHistory(pro, '2026-01-01T00:00:00Z', now)).toBe(true);
  });
  it('monthly active installs: soft levels', () => {
    expect(installUsage(free, 100)).toMatchObject({ level: 'ok', limit: 1000 });
    expect(installUsage(free, 800).level).toBe('near');
    expect(installUsage(free, 1000).level).toBe('near');
    expect(installUsage(free, 1001).level).toBe('over');
    expect(installUsage(pro, 1001).level).toBe('ok');
  });
  it('subscription status decides the plan', () => {
    for (const s of ['active', 'trialing', 'past_due'] as const) expect(planForSubscription(s, 'pro')).toBe('pro');
    for (const s of ['canceled', 'unpaid', 'incomplete', 'incomplete_expired', 'paused'] as const) expect(planForSubscription(s, 'pro')).toBe('free');
    expect(planForSubscription(null, 'pro')).toBe('free');
  });
});

describe('install cap', () => {
  const pro = entitlements('pro');
  const day = 86_400_000;
  const now = new Date('2027-01-20T00:00:00Z');
  const ago = (days: number) => new Date(now.getTime() - days * day);

  it('under the limit nothing is capped and there is no grace', () => {
    expect(installCap(pro, 25_000, ago(30), now)).toEqual({ capped: false, capsAt: null });
  });
  it('over the limit: a 7-day grace from the first count above it', () => {
    expect(INSTALL_CAP).toEqual({ graceDays: 7, ratio: 1.2 });
    const r = installCap(pro, 26_000, ago(3), now);
    expect(r.capped).toBe(false);
    expect(r.capsAt?.toISOString()).toBe(new Date(ago(3).getTime() + 7 * day).toISOString());
    expect(installCap(pro, 26_000, ago(7), now).capped).toBe(true);
  });
  it('above 120% of the limit: capped right away', () => {
    expect(installCap(pro, 30_000, now, now).capped).toBe(false);
    expect(installCap(pro, 30_001, now, now).capped).toBe(true);
    expect(installCap(pro, 30_001, null, now).capped).toBe(true);
  });
  it('capped: screenshots and cloud push pause, with the next plan up', () => {
    const capped = entitlements('pro', { installsCapped: true });
    expect(canAttachScreenshots(capped)).toMatchObject({ allowed: false, reason: 'install_cap', upgradeTo: 'studio' });
    expect(canUseCloudPush(capped)).toMatchObject({ allowed: false, reason: 'install_cap', upgradeTo: 'studio' });
    const shots = canAttachScreenshots(capped);
    expect(shots.allowed ? '' : shots.message).toMatch(/Upgrade to Studio to resume/);
    expect(feedbackAttachments(capped, [1, 2])).toEqual({ keep: [], dropped: 2 });
  });
  it('capped on Studio: a quote, not an upgrade', () => {
    const d = canUseCloudPush(entitlements('studio', { installsCapped: true }));
    expect(d.allowed ? '' : d.message).toMatch(/Contact us for more than 100,000 installs/);
  });
  it('Free keeps its plan message, not the cap', () => {
    expect(canAttachScreenshots(entitlements('free', { installsCapped: true }))).toMatchObject({ reason: 'screenshots' });
  });
});
