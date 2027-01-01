// Generated from packages/team/src/fake.ts by scripts/vendor-server-modules.mjs. Do not edit: change the package and re-run it.
/** An in-memory TeamStore with the database's rules, for tests and local runs. */
import type { Locale } from '../mail/index.ts';
import { TeamError, type CreatedInvite, type InviteMail, type TeamStore } from './store.ts';

export interface MemoryInvite extends InviteMail {
  id: string;
  projectId: string;
  token: string;
  revoked: boolean;
}

export function memoryTeamStore(seed: {
  projects: Record<string, { name: string; slug: string; owners: string[]; members?: string[]; teamMembers: boolean }>;
  emails?: Record<string, string>;
  /** Users' stored dashboard language. */
  locales?: Record<string, Locale>;
}): TeamStore & { invites: MemoryInvite[] } {
  const invites: MemoryInvite[] = [];
  let n = 0;
  return {
    invites,
    async createInvite(userId, projectId, email): Promise<CreatedInvite> {
      const p = seed.projects[projectId];
      if (!p || !p.owners.includes(userId)) throw new TeamError('PT403');
      if (!p.teamMembers) throw new TeamError('PT402');
      const memberEmails = [...p.owners, ...(p.members ?? [])].map((u) => seed.emails?.[u]);
      if (memberEmails.includes(email)) throw new TeamError('PT409');
      for (const i of invites) if (i.projectId === projectId && i.email === email) i.revoked = true;
      n++;
      const inv: MemoryInvite = {
        id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
        projectId,
        token: `${'t'.repeat(46)}${String(n).padStart(2, '0')}`,
        revoked: false,
        email,
        projectName: p.name,
        projectSlug: p.slug,
        inviterEmail: seed.emails?.[userId] ?? null,
        inviterLocale: seed.locales?.[userId] ?? 'en',
        expiresAt: new Date(Date.now() + 7 * 86_400_000).toISOString(),
      };
      invites.push(inv);
      return { inviteId: inv.id, token: inv.token, expiresAt: inv.expiresAt };
    },
    async inviteMail(inviteId) {
      const i = invites.find((x) => x.id === inviteId && !x.revoked);
      return i ? { email: i.email, projectName: i.projectName, projectSlug: i.projectSlug, inviterEmail: i.inviterEmail, inviterLocale: i.inviterLocale, expiresAt: i.expiresAt } : null;
    },
  };
}
