// Generated from packages/team/src/invites.ts by scripts/vendor-server-modules.mjs. Do not edit: change the package and re-run it.
/**
 * Invite rules, pure. The database is the authority (ops_api.team_create_invite, ops.accept_invite
 * in the team-invites migration); these say the same things to people before and after a call.
 */
import { canAddMember, type Entitlements, type GateDecision } from '../billing/index.ts';

/** How long an invite link works (the migration's `expires_at` default). */
export const INVITE_TTL_DAYS = 7;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const normalizeEmail = (value: unknown): string => (typeof value === 'string' ? value.trim().toLowerCase() : '');
export const isEmail = (value: string): boolean => value.length <= 320 && EMAIL.test(value);

/** The accept page for a token: /invite/<token>. */
export function inviteLink(dashboardUrl: string, token: string): string {
  return new URL(`invite/${encodeURIComponent(token)}`, dashboardUrl.endsWith('/') ? dashboardUrl : `${dashboardUrl}/`).toString();
}

export type InviteState = 'pending' | 'accepted' | 'revoked' | 'expired';

export function inviteState(i: { accepted_at?: string | null; revoked_at?: string | null; expires_at: string }, now: Date = new Date()): InviteState {
  if (i.accepted_at) return 'accepted';
  if (i.revoked_at) return 'revoked';
  return new Date(i.expires_at).getTime() <= now.getTime() ? 'expired' : 'pending';
}

/** May the account's projects get members besides the owner? (one member = the owner alone). */
export const canInvite = (e: Entitlements): GateDecision => canAddMember(e, 1);

/** `ann@example.com` → `a••@example.com`: enough to recognise, for the wrong-address message. */
export function maskEmail(email: string): string {
  const [local = '', domain = ''] = email.split('@');
  if (!domain) return '•••';
  return `${local.slice(0, 1)}${'•'.repeat(Math.max(2, Math.min(local.length - 1, 6)))}@${domain}`;
}

/** Database error codes of the invite functions (PostgREST answers PTxxx as HTTP xxx). */
export type InviteErrorCode = 'PT402' | 'PT403' | 'PT404' | 'PT409' | 'PT410' | 'PT429' | '22023';

const MESSAGES: Record<InviteErrorCode, string> = {
  PT402: 'Team members are part of Pro and Studio. Upgrade to invite your team.',
  PT403: 'Only an owner of this app can do that.',
  PT404: 'This invite does not exist.',
  PT409: 'That person is already a member of this app.',
  PT410: 'This invite has expired or was withdrawn. Ask the owner for a new one.',
  PT429: 'Too many open invites. Withdraw some first.',
  '22023': 'Enter a valid email address.',
};

export const isInviteErrorCode = (code: unknown): code is InviteErrorCode => typeof code === 'string' && code in MESSAGES;

/** What to tell the person for a failed call, by error code. */
export function inviteErrorMessage(code: unknown, fallback = 'That did not work. Try again.'): string {
  return isInviteErrorCode(code) ? MESSAGES[code] : fallback;
}
