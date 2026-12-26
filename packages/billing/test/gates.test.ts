import { describe, expect, it } from 'vitest';
import {
  PLANS,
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
    expect(lookupKeys()).toEqual(['pro_monthly_eur', 'pro_yearly_eur']);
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
    expect(d).toMatchObject({ allowed: false, reason: 'app_limit', limit: 1, upgradeTo: 'pro' });
    expect(d.allowed === false && d.message).toMatch(/includes 1 app\b/);
    expect(canCreateApp(pro, 500)).toEqual({ allowed: true });
  });
  it('screenshots: Pro only', () => {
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
  });
  it('cloud push: Pro only', () => {
    const d = canUseCloudPush(free);
    expect(d).toMatchObject({ allowed: false, reason: 'cloud_push', upgradeTo: 'pro' });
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
