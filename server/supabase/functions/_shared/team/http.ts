// Generated from packages/team/src/http.ts by scripts/vendor-server-modules.mjs. Do not edit: change the package and re-run it.
/**
 * The `team` edge function as a plain `(Request) => Response`:
 *
 *   POST /invite   { projectId, email, locale? }   signed-in owner → 201 { inviteId, expiresAt, acceptUrl, mailed }
 *
 * The invitee has no account yet, so the mail goes out in the inviter's language: `locale` (the
 * dashboard page they invited from), else the one stored with their account, else English.
 *
 * The database decides who may invite (an owner, on a plan with team members) and answers with a
 * SQLSTATE that maps to the status here (402 plan, 403 not an owner, 409 already a member, 429 too
 * many open invites, 400 bad address). The mail goes out before the answer, so the owner learns
 * whether it was sent; `acceptUrl` lets them share the link another way (it works only for the
 * invited address). Each invite mails once (ledger key `team-invite:<id>`). Logs carry codes only.
 */
import { mailLocale, type Locale, type Mailer } from '../mail/index.ts';
import { INVITE_TTL_DAYS, inviteLink, isEmail, normalizeEmail } from './invites.ts';
import { TeamError, type TeamStore } from './store.ts';

export interface TeamCaller {
  userId: string;
}

export interface TeamLog {
  info(event: string, fields?: Record<string, string | number | boolean | null>): void;
  error(event: string, fields?: Record<string, string | number | boolean | null>): void;
}

/** The sent-mail ledger (structural: @iauti/platform-notifications' MailLedger fits). */
export interface InviteMailLedger {
  claim(key: string, kind: string): Promise<boolean>;
  release(key: string): Promise<void>;
}

export interface TeamHandlerDeps {
  store: TeamStore;
  /** Null when mail is not configured: invites are still created, `mailed: false`. */
  mailer: Mailer | null;
  ledger?: InviteMailLedger;
  authenticate(req: Request): Promise<TeamCaller | null>;
  dashboardUrl: string;
  log?: TeamLog;
  now?: () => Date;
  basePath?: RegExp;
}

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const silent: TeamLog = { info() {}, error() {} };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const STATUS: Record<string, number> = { PT402: 402, PT403: 403, PT404: 404, PT409: 409, PT429: 429, '22023': 400 };

async function body(req: Request): Promise<Record<string, unknown>> {
  try {
    const v = await req.json();
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export function createTeamHandler(deps: TeamHandlerDeps): (req: Request) => Promise<Response> {
  const log = deps.log ?? silent;
  const base = deps.basePath ?? /^.*?\/team(?=\/|$)/;
  const now = deps.now ?? (() => new Date());

  async function mailInvite(inviteId: string, acceptUrl: string, locale: Locale | null): Promise<boolean> {
    if (!deps.mailer) return false;
    const key = `team-invite:${inviteId}`;
    if (deps.ledger && !(await deps.ledger.claim(key, 'team-invite').catch(() => true))) return true;
    try {
      const m = await deps.store.inviteMail(inviteId);
      if (!m) return false;
      const days = Math.max(1, Math.round((new Date(m.expiresAt).getTime() - now().getTime()) / 86_400_000)) || INVITE_TTL_DAYS;
      await deps.mailer.send({
        to: { email: m.email },
        template: 'team-invite',
        params: { projectName: m.projectName, inviterEmail: m.inviterEmail, acceptUrl, expiresInDays: days },
        locale: locale ?? m.inviterLocale ?? 'en',
        tags: ['team'],
      });
      return true;
    } catch (err) {
      log.error('team.invite.mail', { error: (err as { code?: string }).code ?? (err as Error)?.name ?? 'error' });
      await deps.ledger?.release(key).catch(() => undefined);
      return false;
    }
  }

  async function invite(req: Request) {
    const caller = await deps.authenticate(req);
    if (!caller) return json(401, { error: 'sign in first' });
    const b = await body(req);
    const projectId = typeof b.projectId === 'string' ? b.projectId : '';
    const email = normalizeEmail(b.email);
    if (!UUID.test(projectId)) return json(400, { error: 'projectId' });
    if (!isEmail(email)) return json(400, { error: '22023' });
    let created;
    try {
      created = await deps.store.createInvite(caller.userId, projectId, email);
    } catch (err) {
      if (err instanceof TeamError && STATUS[err.code]) {
        log.info('team.invite.refused', { code: err.code });
        return json(STATUS[err.code]!, { error: err.code });
      }
      throw err;
    }
    const acceptUrl = inviteLink(deps.dashboardUrl, created.token);
    const locale = b.locale === undefined || b.locale === null ? null : mailLocale(b.locale);
    const mailed = await mailInvite(created.inviteId, acceptUrl, locale);
    log.info('team.invite', { mailed });
    return json(201, { inviteId: created.inviteId, expiresAt: created.expiresAt, acceptUrl, mailed });
  }

  return async (req: Request) => {
    const path = new URL(req.url).pathname.replace(base, '') || '/';
    try {
      if (req.method !== 'POST') return json(405, { error: 'POST only' });
      if (path === '/invite') return await invite(req);
      return json(404, { error: 'no such route' });
    } catch (err) {
      log.error('team.error', { error: (err as { code?: string }).code ?? (err as Error)?.name ?? 'error' });
      return json(500, { error: 'internal error' });
    }
  };
}

