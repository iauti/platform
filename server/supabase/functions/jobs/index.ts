// IAUTI Platform scheduled jobs.
//
//   POST /functions/v1/jobs/usage-alerts   x-cron-secret: <JOBS_CRON_SECRET>  → 200 { checked, alerts, delivered, skipped, failed }
//   POST /functions/v1/jobs/retention      x-cron-secret: <JOBS_CRON_SECRET>  → 200 { reports, installs, …, files }
//
// pg_cron calls usage-alerts daily at 07:00 UTC (ops.trigger_usage_alerts, migration 20261226150000)
// and retention at 03:00 UTC (ops.trigger_job, migration 20261226170000), with the URL and secret
// from Vault.
//
// usage-alerts: Free accounts whose apps reached 80% or 100% of the monthly active installs get one
// mail per step and month (the ledger in ops.mail_log), unless the owner switched install-limit
// warnings off. Logic: packages/billing usage-alerts, tested with fakes.
//
// retention: ops_api.retention_sweep deletes what is older than 13 months (privacy policy §4) and
// returns the storage folders of deleted feedback threads; their screenshots are removed here.
//
// Env: JOBS_CRON_SECRET (without it every call is 503), BREVO_API_KEY, DASHBOARD_URL.
// Logs counts and error codes only.
import { createUsageJobHandler, rpcUsageSource, runUsageAlerts, type RpcClient } from '../_shared/billing/index.ts';
import { env, notifierFor, serviceClient } from '../_shared/server.ts';

const supabase = serviceClient();
const api = supabase.schema('ops_api') as unknown as RpcClient;
const notifier = notifierFor(api);
const secret = env('JOBS_CRON_SECRET');

const usage = createUsageJobHandler({
  secret,
  async run() {
    const result = await runUsageAlerts({
      source: rpcUsageSource(api),
      notify: (a) => notifier.notify({ type: 'usage.near_limit', accountId: a.accountId, used: a.used, limit: a.limit, level: a.level, planName: a.planName, pauses: a.pauses }),
    });
    console.log('jobs.usage_alerts', JSON.stringify(result));
    return result;
  },
});

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

function sameSecret(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

async function retention(req: Request): Promise<Response> {
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' });
  if (!secret) return json(503, { error: 'not_configured' });
  if (!sameSecret(req.headers.get('x-cron-secret') ?? '', secret)) return json(401, { error: 'unauthorized' });
  const { data, error } = await supabase.schema('ops_api').rpc('retention_sweep');
  if (error) {
    console.error('jobs.retention', JSON.stringify({ code: error.code ?? 'rpc' }));
    return json(500, { error: 'failed' });
  }
  const { folders = [], ...counts } = (data ?? {}) as { folders?: string[] } & Record<string, number>;
  const bucket = supabase.storage.from('appops-attachments');
  let files = 0;
  let fileErrors = 0;
  for (const folder of folders) {
    const { data: list, error: listError } = await bucket.list(folder, { limit: 100 });
    if (listError) { fileErrors++; continue; }
    const paths = (list ?? []).map((f) => `${folder}/${f.name}`);
    if (!paths.length) continue;
    const { error: removeError } = await bucket.remove(paths);
    if (removeError) fileErrors++;
    else files += paths.length;
  }
  const result = { ...counts, files, fileErrors };
  console.log('jobs.retention', JSON.stringify(result));
  return json(200, result);
}

Deno.serve((req) => (new URL(req.url).pathname.endsWith('/retention') ? retention(req) : usage(req)));
