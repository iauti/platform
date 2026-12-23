// IAUTI Platform scheduled jobs.
//
//   POST /functions/v1/jobs/usage-alerts   x-cron-secret: <JOBS_CRON_SECRET>  → 200 { checked, alerts, delivered, skipped, failed }
//
// pg_cron calls it daily at 07:00 UTC (ops.trigger_usage_alerts, migration 20261226150000, with
// the URL and secret from Vault). Free accounts whose apps reached 80% or 100% of the monthly
// active installs get one mail per step and month (the ledger in ops.mail_log), unless the owner
// switched install-limit warnings off. Logic: packages/billing usage-alerts, tested with fakes.
//
// Env: JOBS_CRON_SECRET (without it every call is 503), BREVO_API_KEY, DASHBOARD_URL.
// Logs counts and error codes only.
import { createUsageJobHandler, rpcUsageSource, runUsageAlerts, type RpcClient } from '../_shared/billing/index.ts';
import { env, notifierFor, serviceClient } from '../_shared/server.ts';

const api = serviceClient().schema('ops_api') as unknown as RpcClient;
const notifier = notifierFor(api);

const handler = createUsageJobHandler({
  secret: env('JOBS_CRON_SECRET'),
  async run() {
    const result = await runUsageAlerts({
      source: rpcUsageSource(api),
      notify: (a) => notifier.notify({ type: 'usage.near_limit', accountId: a.accountId, used: a.used, limit: a.limit, level: a.level, planName: a.planName }),
    });
    console.log('jobs.usage_alerts', JSON.stringify(result));
    return result;
  },
});

Deno.serve(handler);
