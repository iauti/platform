/**
 * Team invites in the dashboard: the rules come from @iauti/platform-team; this calls the `team`
 * edge function (which mails the invite) as the signed-in owner. Refusals come back as codes the
 * settings page words in the reader's language (Settings.team.errors.<code>).
 */
import { inviteErrorMessage, isEmail, isInviteErrorCode, normalizeEmail, type InviteErrorCode } from '@iauti/platform-team';

export { canInvite, inviteErrorMessage, inviteState, maskEmail } from '@iauti/platform-team';

/** Why an invite, a withdrawn invite or a removal did not go through. */
export const INVITE_ERRORS = ['upgrade', 'notOwner', 'notFound', 'alreadyMember', 'expired', 'tooMany', 'invalidEmail', 'signIn', 'unreachable', 'unavailable'] as const;
export type InviteError = (typeof INVITE_ERRORS)[number];
export const isInviteError = (v: unknown): v is InviteError => typeof v === 'string' && (INVITE_ERRORS as readonly string[]).includes(v);

const BY_CODE: Record<InviteErrorCode, InviteError> = {
  PT402: 'upgrade',
  PT403: 'notOwner',
  PT404: 'notFound',
  PT409: 'alreadyMember',
  PT410: 'expired',
  PT429: 'tooMany',
  '22023': 'invalidEmail',
};

/** A database or team-function code (PT402, 22023 …) as an InviteError; null when it is none of them. */
export const inviteErrorOf = (code: unknown): InviteError | null => (isInviteErrorCode(code) && Object.hasOwn(BY_CODE, code) ? BY_CODE[code] : null);

export type InviteCall =
  | { ok: true; email: string; acceptUrl: string; mailed: boolean }
  | { ok: false; error: InviteError };

/** POST /functions/v1/team/invite as the signed-in user. */
export async function callInvite(
  /** `locale`: the inviter's dashboard language, which the mail goes out in (the invitee has no account yet). */
  input: { projectId: string; email: string; locale?: string },
  { supabaseUrl, anonKey, accessToken, fetch: doFetch = fetch }: { supabaseUrl: string; anonKey: string; accessToken: string; fetch?: typeof fetch },
): Promise<InviteCall> {
  const email = normalizeEmail(input.email);
  if (!isEmail(email)) return { ok: false, error: 'invalidEmail' };
  let res: Response;
  try {
    res = await doFetch(`${supabaseUrl.replace(/\/$/, '')}/functions/v1/team/invite`, {
      method: 'POST',
      headers: { authorization: `Bearer ${accessToken}`, apikey: anonKey, 'content-type': 'application/json' },
      body: JSON.stringify({ projectId: input.projectId, email, ...(input.locale ? { locale: input.locale } : {}) }),
      cache: 'no-store',
    });
  } catch {
    return { ok: false, error: 'unreachable' };
  }
  const json = (await res.json().catch(() => ({}))) as { acceptUrl?: unknown; mailed?: unknown; error?: unknown };
  if (res.status === 201 && typeof json.acceptUrl === 'string' && /^https?:\/\//.test(json.acceptUrl)) {
    return { ok: true, email, acceptUrl: json.acceptUrl, mailed: json.mailed === true };
  }
  if (res.status === 401) return { ok: false, error: 'signIn' };
  return { ok: false, error: inviteErrorOf(json.error) ?? 'unavailable' };
}

/**
 * A database error from the invite functions (PostgREST passes the SQLSTATE as `code`) as an
 * English sentence. The invite page uses it; the settings page uses inviteErrorOf and its messages.
 */
export const inviteDbError = (error: { code?: string } | null | undefined, fallback?: string) =>
  error ? inviteErrorMessage(error.code, fallback) : null;
