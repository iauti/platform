// Generated from packages/team/src/store.ts by scripts/vendor-server-modules.mjs. Do not edit: change the package and re-run it.
/** The invite store port: what the `team` edge function needs from the database. */
import type { Locale } from '../mail/index.ts';

export interface CreatedInvite {
  inviteId: string;
  /** Plaintext, once: it goes into the mail; the database keeps only its hash. */
  token: string;
  expiresAt: string;
}

export interface InviteMail {
  email: string;
  projectName: string;
  projectSlug: string;
  inviterEmail: string | null;
  /** The inviter's dashboard language, stored with their account ('en' when unknown). */
  inviterLocale?: Locale;
  expiresAt: string;
}

export interface TeamStore {
  /** Creates (or replaces) the pending invite of `email` to `projectId`, as `userId`. Throws TeamError. */
  createInvite(userId: string, projectId: string, email: string): Promise<CreatedInvite>;
  /** What the mail of a pending invite says; null once it is no longer pending. */
  inviteMail(inviteId: string): Promise<InviteMail | null>;
}

/** A refusal from the database, by its SQLSTATE (see InviteErrorCode). */
export class TeamError extends Error {
  constructor(readonly code: string) {
    super(`team: ${code}`);
    this.name = 'TeamError';
  }
}
