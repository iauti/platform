// IAUTI Platform update reminders by push.
//
//   POST /functions/v1/push/providers  { projectId, provider, config }                       owner JWT → 201 { provider, summary, signingSecret? }
//   POST /functions/v1/push/send       { projectId, idempotencyKey, via, audience, message }  owner JWT → 200 { sendId, status, claimed, sent, failed, invalid, created }
//   POST /functions/v1/push/auto       x-cron-secret: <JOBS_CRON_SECRET>                        → 200 { candidates, started, sent, failed, invalid, errors }
//
// The caller's JWT is verified here (deployed with --no-verify-jwt, like team). The database
// decides who may do what in ops_api: an owner of the project; Pro for IAUTI Cloud delivery
// (APNs, FCM, Expo) and automatic reminders; the 7-day cap per install. Credentials are sealed
// with PUSH_SECRETS_KEY (AES-256-GCM, bound to project and provider) before they reach the
// database, which only the service role can read; they are never sent back. /auto runs daily
// from pg_cron (`push-reminders`, ops.trigger_job). All logic is in packages/push
// (createPushHandler), tested with fakes and against the migrations.
//
// Env: PUSH_SECRETS_KEY (32 random bytes, base64; without it every call that needs credentials is
// 503), JOBS_CRON_SECRET (shared with the jobs function). Never logs tokens, credentials or text.
import { createPushHandler, rpcPushStore, secretsKey, type RpcClient } from '../_shared/push/index.ts';
import { env, serviceClient } from '../_shared/server.ts';
import { reportEvent } from '../_shared/observe.ts';

const supabase = serviceClient();
const api = supabase.schema('ops_api') as unknown as RpcClient;

const log = {
  info: (event: string, fields?: Record<string, unknown>) => console.log(event, JSON.stringify(fields ?? {})),
  error: (event: string, fields?: Record<string, unknown>) => {
    console.error(event, JSON.stringify(fields ?? {}));
    reportEvent('push', event);
  },
};

let key: CryptoKey | null = null;
const rawKey = env('PUSH_SECRETS_KEY');
if (rawKey) {
  try {
    key = await secretsKey(rawKey);
  } catch {
    log.error('push.config', { error: 'PUSH_SECRETS_KEY must be 32 bytes, base64' });
  }
}

const handler = createPushHandler({
  store: rpcPushStore(api),
  secretsKey: key,
  cronSecret: env('JOBS_CRON_SECRET'),
  fetch: (input, init) => fetch(input, init),
  async authenticate(req) {
    const token = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
    if (!token) return null;
    const { data, error } = await supabase.auth.getUser(token);
    if (error || !data.user) return null;
    return { userId: data.user.id };
  },
  log,
});

Deno.serve(handler);
