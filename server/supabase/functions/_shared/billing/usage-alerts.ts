// Generated from packages/billing/src/usage-alerts.ts by scripts/vendor-server-modules.mjs. Do not edit: change the package and re-run it.
/**
 * The daily install-limit check: which accounts reached 80% or 100% of their plan's monthly
 * active installs. Pure rules plus a runner over two ports (the candidates query and the
 * notifier), so the edge function (`jobs`) only wires them. Mail goes out once per account, step
 * and month: the notifications ledger keys `usage-near-limit:<account>:<level>:<YYYY-MM>`.
 */
import { NEAR_LIMIT } from './gates.ts';
import { PLANS, planOf, type PlanId } from './plans.ts';
import type { RpcClient } from './rpc-store.ts';

/** Plans that get the warning: every plan (Studio's answer is a quote; see installCapDenial). */
export const USAGE_ALERT_PLANS: readonly PlanId[] = ['free', 'indie', 'pro', 'studio'];

export type UsageAlertLevel = 'near' | 'over';

export interface UsageAlert {
  accountId: string;
  used: number;
  limit: number;
  level: UsageAlertLevel;
  planName: string;
  /** The plan has something the install cap pauses (screenshots, IAUTI Cloud push). */
  pauses: boolean;
}

/** 80% of the limit and up is `near`; the limit itself and up is `over`; below 80%, nothing. */
export function usageAlertLevel(limit: number, used: number): UsageAlertLevel | null {
  if (!(limit > 0) || !Number.isFinite(used)) return null;
  if (used >= limit) return 'over';
  return used >= Math.ceil(limit * NEAR_LIMIT) ? 'near' : null;
}

/** The fewest active installs that may need a warning on a plan (what the query filters on). */
export const usageAlertThreshold = (plan: PlanId): number => Math.ceil(PLANS[plan].limits.monthlyActiveInstalls * NEAR_LIMIT);

export interface UsageRow {
  accountId: string;
  plan: string;
  activeInstalls: number;
}

/** Rows from the query → the warnings to send (rows on other plans or under 80% are dropped). */
export function usageAlerts(rows: readonly UsageRow[], plans: readonly PlanId[] = USAGE_ALERT_PLANS): UsageAlert[] {
  const out: UsageAlert[] = [];
  for (const r of rows) {
    const plan = planOf(r.plan);
    if (!plans.includes(plan.id) || plan.id !== r.plan) continue;
    const used = Math.max(0, Math.floor(Number(r.activeInstalls) || 0));
    const limit = plan.limits.monthlyActiveInstalls;
    const level = usageAlertLevel(limit, used);
    if (level) out.push({ accountId: r.accountId, used, limit, level, planName: plan.name, pauses: plan.limits.screenshots || plan.limits.cloudPush });
  }
  return out;
}

export interface UsageSource {
  /** Accounts on `plan` with at least `minInstalls` installs seen in the last 30 days. */
  candidates(plan: PlanId, minInstalls: number): Promise<UsageRow[]>;
}

export interface UsageJobResult {
  checked: number;
  alerts: number;
  delivered: number;
  skipped: number;
  failed: number;
}

/**
 * Check every alerting plan and hand each warning to `notify` (one at a time: a few accounts a
 * day). A failing notify counts as failed and the run goes on; the ledger lets tomorrow retry.
 */
export async function runUsageAlerts({
  source,
  notify,
  plans = USAGE_ALERT_PLANS,
}: {
  source: UsageSource;
  notify: (alert: UsageAlert) => Promise<{ delivered: number; skipped: number; failed: number }>;
  plans?: readonly PlanId[];
}): Promise<UsageJobResult> {
  const result: UsageJobResult = { checked: 0, alerts: 0, delivered: 0, skipped: 0, failed: 0 };
  for (const plan of plans) {
    const rows = await source.candidates(plan, usageAlertThreshold(plan));
    result.checked += rows.length;
    for (const alert of usageAlerts(rows, [plan])) {
      result.alerts++;
      try {
        const r = await notify(alert);
        result.delivered += r.delivered;
        result.skipped += r.skipped;
        result.failed += r.failed;
      } catch {
        result.failed++;
      }
    }
  }
  return result;
}

/** `ops_api.usage_candidates(p_plan, p_min_installs)` → account_id, plan, active_installs. */
export function rpcUsageSource(client: RpcClient): UsageSource {
  return {
    async candidates(plan, minInstalls) {
      const { data, error } = await client.rpc('usage_candidates', { p_plan: plan, p_min_installs: minInstalls });
      if (error) throw Object.assign(new Error(`usage_candidates: ${error.code ?? 'error'}`), { code: error.code });
      const rows = Array.isArray(data) ? (data as Record<string, unknown>[]) : [];
      return rows.map((r) => ({ accountId: String(r.account_id), plan: String(r.plan), activeInstalls: Number(r.active_installs) || 0 }));
    },
  };
}

/** Equal strings in time that does not depend on where they differ. */
function sameSecret(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0 && x.length > 0;
}

/**
 * `POST …/usage-alerts` with `x-cron-secret`: pg_cron's call (ops.trigger_usage_alerts). Without
 * a configured secret it answers 503 and runs nothing; a wrong secret is 401.
 */
export function createUsageJobHandler({
  secret,
  run,
  log = { error: (e: string, f: Record<string, unknown>) => console.error(e, JSON.stringify(f)) },
}: {
  secret: string;
  run: () => Promise<UsageJobResult>;
  log?: { error(event: string, fields: Record<string, unknown>): void };
}) {
  const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  return async (req: Request): Promise<Response> => {
    const path = new URL(req.url).pathname;
    if (!path.endsWith('/usage-alerts')) return json(404, { error: 'not_found' });
    if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' });
    if (!secret) return json(503, { error: 'not_configured' });
    if (!sameSecret(req.headers.get('x-cron-secret') ?? '', secret)) return json(401, { error: 'unauthorized' });
    try {
      return json(200, await run());
    } catch (e) {
      log.error('jobs.usage_alerts', { code: (e as { code?: string }).code ?? 'error' });
      return json(500, { error: 'failed' });
    }
  };
}
