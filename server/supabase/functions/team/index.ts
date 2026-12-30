// IAUTI Platform team invites.
//
//   POST /functions/v1/team/invite  { projectId, email }  user JWT → 201 { inviteId, expiresAt, acceptUrl, mailed }
//
// The caller's JWT is verified here (deployed with --no-verify-jwt, like billing); the database
// decides whether they may invite (an owner of the project, on a plan with team members) in
// ops_api.team_create_invite. The invite mail goes through Brevo (the mail package) and is
// claimed once in ops.mail_log. Accepting, withdrawing and removing members happen in the
// dashboard as the signed-in user (ops.accept_invite, ops.revoke_invite, ops.remove_member).
// All logic is in packages/team (createTeamHandler), tested with fakes.
//
// Env: BREVO_API_KEY (without it invites are created and answered `mailed: false`), DASHBOARD_URL.
// Never logs addresses, tokens or keys.
import { createMailer, brevoTransport } from '../_shared/mail/index.ts';
import { rpcMailLedger } from '../_shared/notifications/index.ts';
import { createTeamHandler, rpcTeamStore, type RpcClient } from '../_shared/team/index.ts';
import { DASHBOARD_URL, env, serviceClient } from '../_shared/server.ts';
import { reportEvent } from '../_shared/observe.ts';

const supabase = serviceClient();
const api = supabase.schema('ops_api') as unknown as RpcClient;
const apiKey = env('BREVO_API_KEY');

const handler = createTeamHandler({
  store: rpcTeamStore(api),
  mailer: apiKey ? createMailer({ transport: brevoTransport({ apiKey }) }) : null,
  ledger: rpcMailLedger(api),
  dashboardUrl: DASHBOARD_URL,
  async authenticate(req) {
    const token = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
    if (!token) return null;
    const { data, error } = await supabase.auth.getUser(token);
    if (error || !data.user) return null;
    return { userId: data.user.id };
  },
  log: {
    info: (event, fields) => console.log(event, JSON.stringify(fields ?? {})),
    error: (event, fields) => {
      console.error(event, JSON.stringify(fields ?? {}));
      reportEvent('team', event);
    },
  },
});

Deno.serve(handler);
