/**
 * Team invites in the dashboard: the rules and messages come from @iauti/platform-team; this
 * calls the `team` edge function (which mails the invite) as the signed-in owner.
 */
import { inviteErrorMessage, isEmail, normalizeEmail } from '@iauti/platform-team';

export { canInvite, inviteErrorMessage, inviteState, maskEmail } from '@iauti/platform-team';

export type InviteCall =
  | { ok: true; email: string; acceptUrl: string; mailed: boolean }
  | { ok: false; error: string };

/** POST /functions/v1/team/invite as the signed-in user. */
export async function callInvite(
  input: { projectId: string; email: string },
  { supabaseUrl, anonKey, accessToken, fetch: doFetch = fetch }: { supabaseUrl: string; anonKey: string; accessToken: string; fetch?: typeof fetch },
): Promise<InviteCall> {
  const email = normalizeEmail(input.email);
  if (!isEmail(email)) return { ok: false, error: inviteErrorMessage('22023') };
  let res: Response;
  try {
    res = await doFetch(`${supabaseUrl.replace(/\/$/, '')}/functions/v1/team/invite`, {
      method: 'POST',
      headers: { authorization: `Bearer ${accessToken}`, apikey: anonKey, 'content-type': 'application/json' },
      body: JSON.stringify({ projectId: input.projectId, email }),
      cache: 'no-store',
    });
  } catch {
    return { ok: false, error: 'Could not reach the server. Try again.' };
  }
  const json = (await res.json().catch(() => ({}))) as { acceptUrl?: unknown; mailed?: unknown; error?: unknown };
  if (res.status === 201 && typeof json.acceptUrl === 'string' && /^https?:\/\//.test(json.acceptUrl)) {
    return { ok: true, email, acceptUrl: json.acceptUrl, mailed: json.mailed === true };
  }
  if (res.status === 401) return { ok: false, error: 'Sign in again.' };
  return { ok: false, error: inviteErrorMessage(json.error, 'Inviting is unavailable right now. Try again.') };
}

/** A database error from the invite functions (PostgREST passes the SQLSTATE as `code`) as a sentence. */
export const inviteDbError = (error: { code?: string } | null | undefined, fallback?: string) =>
  error ? inviteErrorMessage(error.code, fallback) : null;
