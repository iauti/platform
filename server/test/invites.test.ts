import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addUser, as, asService, createApp, failure, migratedDb, type Db } from './support/db';

let db: Db;
let owner: string;
let project: { id: string; account_id: string };

beforeAll(async () => {
  db = await migratedDb();
  owner = await addUser(db, 'owner-inv@example.com');
  project = await createApp(db, owner, 'invite-app');
});
afterAll(() => db?.close());

const setPlan = (plan: string) => db.query(`update ops.accounts set plan = $1 where id = $2`, [plan, project.account_id]);
const invite = (user: string, email: string, p = project.id) =>
  asService(db, async (tx) => (await tx.query<{ invite_id: string; token: string; expires_at: string }>(`select * from ops_api.team_create_invite($1, $2, $3)`, [user, p, email])).rows[0]!);
const accept = (user: string, token: string) => as(db, user, async (tx) => (await tx.query<{ slug: string }>(`select ops.accept_invite($1) slug`, [token])).rows[0]!.slug);
const roleOf = async (user: string) => (await db.query<{ role: string }>(`select role from ops.members where project_id = $1 and user_id = $2`, [project.id, user])).rows[0]?.role ?? null;

describe('team invites', () => {
  it('Free has no team members: inviting is refused with PT402', async () => {
    await setPlan('free');
    expect(await failure(() => invite(owner, 'friend@example.com'))).toMatchObject({ code: 'PT402' });
  });

  it('only an owner invites', async () => {
    await setPlan('pro');
    const stranger = await addUser(db, 'stranger-inv@example.com');
    expect(await failure(() => invite(stranger, 'friend@example.com'))).toMatchObject({ code: 'PT403' });
  });

  it('the invited address accepts and becomes a member; the token is stored only as a hash', async () => {
    await setPlan('pro');
    const inv = await invite(owner, ' Friend@Example.com ');
    expect(inv.token).toMatch(/^[0-9a-f]{48}$/);
    const { rows } = await db.query<{ email: string; token_hash: string }>(`select email, token_hash from ops.invites where id = $1`, [inv.invite_id]);
    expect(rows[0]!.email).toBe('friend@example.com');
    expect(rows[0]!.token_hash).not.toContain(inv.token);

    const friend = await addUser(db, 'friend@example.com');
    const preview = await as(db, friend, async (tx) => (await tx.query(`select project_slug, state, email_matches from ops.invite_preview($1)`, [inv.token])).rows);
    expect(preview).toEqual([{ project_slug: 'invite-app', state: 'pending', email_matches: true }]);
    expect(await accept(friend, inv.token)).toBe('invite-app');
    expect(await roleOf(friend)).toBe('member');
    // Accepting twice is fine for the same user; the project shows up through RLS.
    expect(await accept(friend, inv.token)).toBe('invite-app');
    const seen = await as(db, friend, async (tx) => (await tx.query(`select slug from ops.projects`)).rows);
    expect(seen).toEqual([{ slug: 'invite-app' }]);
  });

  it('someone else holding the link cannot use it', async () => {
    const inv = await invite(owner, 'second@example.com');
    const other = await addUser(db, 'other-inv@example.com');
    expect(await failure(() => accept(other, inv.token))).toMatchObject({ code: 'PT403' });
    const preview = await as(db, other, async (tx) => (await tx.query(`select email_matches from ops.invite_preview($1)`, [inv.token])).rows);
    expect(preview).toEqual([{ email_matches: false }]);
    expect(await roleOf(other)).toBeNull();
  });

  it('an unconfirmed address does not count', async () => {
    const inv = await invite(owner, 'unconfirmed@example.com');
    const { rows } = await db.query<{ id: string }>(`insert into auth.users (email) values ('unconfirmed@example.com') returning id`);
    expect(await failure(() => accept(rows[0]!.id, inv.token))).toMatchObject({ code: 'PT403' });
  });

  it('expired, revoked and unknown invites are refused', async () => {
    const late = await addUser(db, 'late@example.com');
    const inv = await invite(owner, 'late@example.com');
    await db.query(`update ops.invites set expires_at = now() - interval '1 minute' where id = $1`, [inv.invite_id]);
    expect(await failure(() => accept(late, inv.token))).toMatchObject({ code: 'PT410' });

    const again = await invite(owner, 'late@example.com');
    await as(db, owner, (tx) => tx.query(`select ops.revoke_invite($1)`, [again.invite_id]));
    expect(await failure(() => accept(late, again.token))).toMatchObject({ code: 'PT410' });
    expect(await failure(() => accept(late, 'f'.repeat(48)))).toMatchObject({ code: 'PT404' });
  });

  it('inviting the same address again replaces the pending invite', async () => {
    const first = await invite(owner, 'twice@example.com');
    const second = await invite(owner, 'twice@example.com');
    const { rows } = await db.query<{ id: string; revoked: boolean }>(`select id, revoked_at is not null revoked from ops.invites where email = 'twice@example.com' order by created_at`);
    expect(rows.map((r) => [r.id, r.revoked])).toEqual([[first.invite_id, true], [second.invite_id, false]]);
  });

  it('a member cannot be invited again', async () => {
    expect(await failure(() => invite(owner, 'friend@example.com'))).toMatchObject({ code: 'PT409' });
  });

  it('accepting re-checks the plan', async () => {
    const inv = await invite(owner, 'downgrade@example.com');
    const user = await addUser(db, 'downgrade@example.com');
    await setPlan('free');
    expect(await failure(() => accept(user, inv.token))).toMatchObject({ code: 'PT402' });
    await setPlan('pro');
  });

  it('owners read their invites, without the token hash; members and others read none', async () => {
    const own = await as(db, owner, async (tx) => (await tx.query(`select email from ops.invites where project_id = $1`, [project.id])).rows);
    expect(own.length).toBeGreaterThan(0);
    expect((await failure(() => as(db, owner, (tx) => tx.query(`select token_hash from ops.invites`))))?.code).toBe('42501');
    const friend = (await db.query<{ id: string }>(`select id from auth.users where email = 'friend@example.com'`)).rows[0]!.id;
    expect(await as(db, friend, async (tx) => (await tx.query(`select id from ops.invites`)).rows)).toEqual([]);
    expect((await failure(() => as(db, owner, (tx) => tx.query(`insert into ops.invites (project_id, email, token_hash) values ($1, 'x@y.z', 'h')`, [project.id]))))?.code).toBe('42501');
  });

  it('a member cannot revoke invites or remove others; a member can leave; the owner stays', async () => {
    const friend = (await db.query<{ id: string }>(`select id from auth.users where email = 'friend@example.com'`)).rows[0]!.id;
    const pending = (await db.query<{ id: string }>(`select id from ops.invites where email = 'twice@example.com' and revoked_at is null`)).rows[0]!.id;
    expect(await failure(() => as(db, friend, (tx) => tx.query(`select ops.revoke_invite($1)`, [pending])))).toMatchObject({ code: 'PT403' });
    expect(await failure(() => as(db, friend, (tx) => tx.query(`select ops.remove_member($1, $2)`, [project.id, owner])))).toMatchObject({ code: 'PT403' });
    expect(await failure(() => as(db, owner, (tx) => tx.query(`select ops.remove_member($1, $2)`, [project.id, owner])))).toMatchObject({ code: 'PT409' });
    await as(db, friend, (tx) => tx.query(`select ops.remove_member($1, $2)`, [project.id, friend]));
    expect(await roleOf(friend)).toBeNull();
  });

  it('an owner removes a member', async () => {
    const inv = await invite(owner, 'removed@example.com');
    const user = await addUser(db, 'removed@example.com');
    await accept(user, inv.token);
    await as(db, owner, (tx) => tx.query(`select ops.remove_member($1, $2)`, [project.id, user]));
    expect(await roleOf(user)).toBeNull();
  });

  it('invite_mail says what the mail needs, for pending invites only', async () => {
    const inv = await invite(owner, 'mail@example.com');
    const rows = await asService(db, async (tx) => (await tx.query(`select email, project_name, inviter_email from ops_api.invite_mail($1)`, [inv.invite_id])).rows);
    expect(rows).toEqual([{ email: 'mail@example.com', project_name: 'invite-app', inviter_email: 'owner-inv@example.com' }]);
    await as(db, owner, (tx) => tx.query(`select ops.revoke_invite($1)`, [inv.invite_id]));
    expect(await asService(db, async (tx) => (await tx.query(`select * from ops_api.invite_mail($1)`, [inv.invite_id])).rows)).toEqual([]);
  });
});
