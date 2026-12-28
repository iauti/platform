import { describe, expect, it } from 'vitest';
import { createUsageJobHandler, rpcUsageSource, runUsageAlerts, usageAlertLevel, usageAlerts, usageAlertThreshold, type UsageAlert } from '../src';

describe('usage alerts', () => {
  it('warns from 80% and again at the limit', () => {
    expect(usageAlertLevel(1000, 799)).toBeNull();
    expect(usageAlertLevel(1000, 800)).toBe('near');
    expect(usageAlertLevel(1000, 999)).toBe('near');
    expect(usageAlertLevel(1000, 1000)).toBe('over');
    expect(usageAlertLevel(1000, 4000)).toBe('over');
    expect(usageAlertLevel(0, 10)).toBeNull();
    expect(usageAlertThreshold('free')).toBe(800);
  });
  it('every plan gets them, with the plan name, limit and whether something pauses', () => {
    expect(
      usageAlerts([
        { accountId: 'a', plan: 'free', activeInstalls: 812.7 },
        { accountId: 'b', plan: 'free', activeInstalls: 1200 },
        { accountId: 'c', plan: 'free', activeInstalls: 10 },
        { accountId: 'd', plan: 'pro', activeInstalls: 30_000 },
        { accountId: 'e', plan: 'gold', activeInstalls: 5000 },
        { accountId: 'f', plan: 'studio', activeInstalls: 150_000 },
        { accountId: 'g', plan: 'indie', activeInstalls: 4_000 },
      ]),
    ).toEqual([
      { accountId: 'a', used: 812, limit: 1000, level: 'near', planName: 'Free', pauses: false },
      { accountId: 'b', used: 1200, limit: 1000, level: 'over', planName: 'Free', pauses: false },
      { accountId: 'd', used: 30000, limit: 25000, level: 'over', planName: 'Pro', pauses: true },
      { accountId: 'f', used: 150000, limit: 100000, level: 'over', planName: 'Studio', pauses: true },
      { accountId: 'g', used: 4000, limit: 5000, level: 'near', planName: 'Indie', pauses: true },
    ]);
  });
  it('the runner queries from the threshold, notifies each warning and survives a failing one', async () => {
    const asked: [string, number][] = [];
    const seen: UsageAlert[] = [];
    const result = await runUsageAlerts({
      source: {
        async candidates(plan, min) {
          asked.push([plan, min]);
          if (plan !== 'free') return [];
          return [
            { accountId: 'a', plan: 'free', activeInstalls: 900 },
            { accountId: 'b', plan: 'free', activeInstalls: 1000 },
          ];
        },
      },
      notify: async (alert) => {
        seen.push(alert);
        if (alert.accountId === 'b') throw new Error('mail down');
        return { delivered: 1, skipped: 0, failed: 0 };
      },
    });
    expect(asked).toEqual([['free', 800], ['indie', 4000], ['pro', 20000], ['studio', 80000]]);
    expect(seen.map((a) => [a.accountId, a.level])).toEqual([['a', 'near'], ['b', 'over']]);
    expect(result).toEqual({ checked: 2, alerts: 2, delivered: 1, skipped: 0, failed: 1 });
  });
  it('reads candidates over rpc', async () => {
    const calls: unknown[] = [];
    const source = rpcUsageSource({
      rpc: async (fn, args) => {
        calls.push([fn, args]);
        return { data: [{ account_id: 'a', plan: 'free', active_installs: '850' }], error: null };
      },
    });
    expect(await source.candidates('free', 800)).toEqual([{ accountId: 'a', plan: 'free', activeInstalls: 850 }]);
    expect(calls).toEqual([['usage_candidates', { p_plan: 'free', p_min_installs: 800 }]]);
    const failing = rpcUsageSource({ rpc: async () => ({ data: null, error: { code: '42501', message: 'denied' } }) });
    await expect(failing.candidates('free', 800)).rejects.toThrow('usage_candidates: 42501');
  });
});

describe('usage job handler', () => {
  const ok = { checked: 1, alerts: 1, delivered: 1, skipped: 0, failed: 0 };
  const post = (headers: Record<string, string> = {}, path = '/jobs/usage-alerts', method = 'POST') =>
    new Request(`https://x.supabase.co/functions/v1${path}`, { method, headers });
  it('runs with the right secret only', async () => {
    let runs = 0;
    const handler = createUsageJobHandler({ secret: 's3cret-value', run: async () => (runs++, ok) });
    expect((await handler(post())).status).toBe(401);
    expect((await handler(post({ 'x-cron-secret': 's3cret-valuX' }))).status).toBe(401);
    expect((await handler(post({ 'x-cron-secret': 's3cret' }))).status).toBe(401);
    expect((await handler(post({ 'x-cron-secret': 's3cret-value' }, '/jobs/other'))).status).toBe(404);
    expect((await handler(post({ 'x-cron-secret': 's3cret-value' }, '/jobs/usage-alerts', 'GET'))).status).toBe(405);
    expect(runs).toBe(0);
    const res = await handler(post({ 'x-cron-secret': 's3cret-value' }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(ok);
    expect(runs).toBe(1);
  });
  it('without a configured secret nothing runs; a failing run is 500 with the code only', async () => {
    expect((await createUsageJobHandler({ secret: '', run: async () => ok })(post({ 'x-cron-secret': '' }))).status).toBe(503);
    const logged: unknown[] = [];
    const handler = createUsageJobHandler({
      secret: 'k',
      run: async () => {
        throw Object.assign(new Error('boom'), { code: 'P0001' });
      },
      log: { error: (e, f) => logged.push([e, f]) },
    });
    expect((await handler(post({ 'x-cron-secret': 'k' }))).status).toBe(500);
    expect(logged).toEqual([['jobs.usage_alerts', { code: 'P0001' }]]);
  });
});
