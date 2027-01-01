import { entitlements } from '@iauti/platform-billing';
import { MailError, memoryMailer } from '@iauti/platform-mail';
import { describe, expect, it } from 'vitest';
import {
  canInvite,
  createTeamHandler,
  inviteErrorMessage,
  inviteLink,
  inviteState,
  isEmail,
  maskEmail,
  memoryTeamStore,
  normalizeEmail,
  rpcTeamStore,
  TeamError,
  type InviteMailLedger,
} from '../src';

const PROJECT = '11111111-1111-4111-8111-111111111111';
const FREE_PROJECT = '22222222-2222-4222-8222-222222222222';

function setup({ caller = 'owner' as string | null, ledger }: { caller?: string | null; ledger?: InviteMailLedger } = {}) {
  const store = memoryTeamStore({
    projects: {
      [PROJECT]: { name: 'Suitcase', slug: 'suitcase', owners: ['owner'], members: ['bob'], teamMembers: true },
      [FREE_PROJECT]: { name: 'Free app', slug: 'free-app', owners: ['owner'], teamMembers: false },
    },
    emails: { owner: 'owner@example.com', bob: 'bob@example.com' },
  });
  const { mailer, sent, transport } = memoryMailer();
  const handler = createTeamHandler({ store, mailer, ledger, authenticate: async () => (caller ? { userId: caller } : null), dashboardUrl: 'https://platform.example.com' });
  return { store, sent, transport, handler };
}

const post = (path: string, body: unknown) =>
  new Request(`https://x.supabase.co/functions/v1/team${path}`, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } });

describe('invite rules', () => {
  it('addresses are trimmed and lowercased', () => {
    expect(normalizeEmail('  Ann@Example.COM ')).toBe('ann@example.com');
    expect(normalizeEmail(42)).toBe('');
    expect(isEmail('ann@example.com')).toBe(true);
    for (const bad of ['', 'ann', 'ann@', '@x.io', 'a b@x.io', `${'a'.repeat(320)}@x.io`]) expect(isEmail(bad)).toBe(false);
  });
  it('the accept link carries the token', () => {
    expect(inviteLink('https://platform.example.com', 'abc')).toBe('https://platform.example.com/invite/abc');
    expect(inviteLink('https://platform.example.com/', 'abc')).toBe('https://platform.example.com/invite/abc');
  });
  it('states', () => {
    const now = new Date('2026-12-23T12:00:00Z');
    expect(inviteState({ expires_at: '2026-12-30T12:00:00Z' }, now)).toBe('pending');
    expect(inviteState({ expires_at: '2026-12-23T12:00:00Z' }, now)).toBe('expired');
    expect(inviteState({ expires_at: '2026-12-30T12:00:00Z', revoked_at: '2026-12-23T00:00:00Z' }, now)).toBe('revoked');
    expect(inviteState({ expires_at: '2026-12-20T12:00:00Z', accepted_at: '2026-12-19T00:00:00Z' }, now)).toBe('accepted');
  });
  it('the plan gate: Free has no team members, Pro has', () => {
    expect(canInvite(entitlements('free'))).toMatchObject({ allowed: false, reason: 'team_members', upgradeTo: 'pro' });
    expect(canInvite(entitlements('pro'))).toEqual({ allowed: true });
  });
  it('masks an address for the wrong-address message', () => {
    expect(maskEmail('ann@example.com')).toBe('a••@example.com');
    expect(maskEmail('x@y.io')).toBe('x••@y.io');
    expect(maskEmail('nope')).toBe('•••');
  });
  it('messages by error code', () => {
    expect(inviteErrorMessage('PT402')).toMatch(/Pro/);
    expect(inviteErrorMessage('PT410')).toMatch(/expired/);
    expect(inviteErrorMessage('XX000', 'fallback')).toBe('fallback');
  });
});

describe('team handler', () => {
  it('an owner invites: 201, the mail goes to the address with the accept link', async () => {
    const { handler, sent, store } = setup();
    const res = await handler(post('/invite', { projectId: PROJECT, email: ' Cat@Example.com ' }));
    expect(res.status).toBe(201);
    const out = await res.json();
    expect(out).toMatchObject({ mailed: true, acceptUrl: `https://platform.example.com/invite/${store.invites[0]!.token}` });
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ to: [{ email: 'cat@example.com' }], subject: 'You are invited to Suitcase on IAUTI Platform', tags: ['team-invite', 'team'] });
    expect(sent[0]!.text).toContain(out.acceptUrl);
    expect(sent[0]!.text).toContain('owner@example.com invited you');
  });

  it('the invite goes out in the inviter’s language: the page they invited from, else the stored one', async () => {
    const de = setup();
    await de.handler(post('/invite', { projectId: PROJECT, email: 'cat@example.com', locale: 'de' }));
    expect(de.sent[0]!.subject).toBe('Sie sind zu Suitcase auf IAUTI Platform eingeladen');
    expect(de.sent[0]!.html).toContain('<html lang="de">');
    const stored = setup();
    const { store } = stored;
    const orig = store.inviteMail.bind(store);
    store.inviteMail = async (id) => ({ ...(await orig(id))!, inviterLocale: 'de' });
    await stored.handler(post('/invite', { projectId: PROJECT, email: 'cat@example.com' }));
    expect(stored.sent[0]!.subject).toBe('Sie sind zu Suitcase auf IAUTI Platform eingeladen');
    const en = setup();
    await en.handler(post('/invite', { projectId: PROJECT, email: 'cat@example.com', locale: 'fr' }));
    expect(en.sent[0]!.subject).toBe('You are invited to Suitcase on IAUTI Platform');
  });

  it('refusals map to statuses: plan 402, not an owner 403, member 409, bad input 400, signed out 401', async () => {
    expect((await setup().handler(post('/invite', { projectId: FREE_PROJECT, email: 'cat@example.com' }))).status).toBe(402);
    expect((await setup({ caller: 'bob' }).handler(post('/invite', { projectId: PROJECT, email: 'cat@example.com' }))).status).toBe(403);
    const member = await setup().handler(post('/invite', { projectId: PROJECT, email: 'bob@example.com' }));
    expect([member.status, await member.json()]).toEqual([409, { error: 'PT409' }]);
    expect((await setup().handler(post('/invite', { projectId: 'nope', email: 'cat@example.com' }))).status).toBe(400);
    expect((await setup().handler(post('/invite', { projectId: PROJECT, email: 'cat' }))).status).toBe(400);
    expect((await setup({ caller: null }).handler(post('/invite', { projectId: PROJECT, email: 'cat@example.com' }))).status).toBe(401);
  });

  it('a mail outage still creates the invite and says it was not mailed', async () => {
    const { handler, transport, store } = setup();
    transport.failWith(new MailError(503, 'unavailable'));
    const res = await handler(post('/invite', { projectId: PROJECT, email: 'cat@example.com' }));
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({ mailed: false });
    expect(store.invites).toHaveLength(1);
  });

  it('with a ledger an invite mails once', async () => {
    const keys = new Set<string>();
    const ledger: InviteMailLedger = { claim: async (k) => (keys.has(k) ? false : (keys.add(k), true)), release: async (k) => void keys.delete(k) };
    const { handler, sent } = setup({ ledger });
    await handler(post('/invite', { projectId: PROJECT, email: 'cat@example.com' }));
    expect([...keys]).toEqual(['team-invite:00000000-0000-4000-8000-000000000001']);
    expect(sent).toHaveLength(1);
  });

  it('routes: POST /invite only', async () => {
    const { handler } = setup();
    expect((await handler(new Request('https://x/functions/v1/team/invite'))).status).toBe(405);
    expect((await handler(post('/nope', {}))).status).toBe(404);
  });
});

describe('rpc team store', () => {
  it('calls the ops_api functions and keeps only the error code', async () => {
    const calls: [string, unknown][] = [];
    const store = rpcTeamStore({
      rpc: async (fn, args) => {
        calls.push([fn, args]);
        if (fn === 'team_create_invite') return { data: [{ invite_id: 'i1', token: 't'.repeat(48), expires_at: '2026-12-30T00:00:00Z' }], error: null };
        return { data: [{ email: 'cat@example.com', project_name: 'Suitcase', project_slug: 'suitcase', inviter_email: null, inviter_locale: 'de', expires_at: '2026-12-30T00:00:00Z' }], error: null };
      },
    });
    expect(await store.createInvite('u1', 'p1', 'cat@example.com')).toEqual({ inviteId: 'i1', token: 't'.repeat(48), expiresAt: '2026-12-30T00:00:00Z' });
    expect(await store.inviteMail('i1')).toMatchObject({ email: 'cat@example.com', inviterEmail: null, inviterLocale: 'de' });
    expect(calls).toEqual([
      ['team_create_invite', { p_user: 'u1', p_project: 'p1', p_email: 'cat@example.com' }],
      ['invite_mail', { p_invite: 'i1' }],
    ]);
    const failing = rpcTeamStore({ rpc: async () => ({ data: null, error: { code: 'PT402', message: 'secret' } }) });
    await expect(failing.createInvite('u', 'p', 'e@x.io')).rejects.toEqual(new TeamError('PT402'));
    expect(await rpcTeamStore({ rpc: async () => ({ data: [], error: null }) }).inviteMail('x')).toBeNull();
  });
});
