import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addUser, as, asService, createApp, failure, migratedDb, type Db } from './support/db';

let db: Db;
let ann: string;
let bob: string;
let app: { id: string; account_id: string };
let key: string;

async function installs(project: string, count: number, tag: string) {
  await db.query(
    `insert into ops.installs (project_id, install_id, platform, app_version, first_seen_at, last_seen_at)
     select $1, 'install-cap-' || $3 || '-' || g, 'ios', '1.0.0', now() - interval '20 days', now() - interval '1 day'
     from generate_series(1, $2::int) g`,
    [project, count, tag],
  );
}

const refresh = () => db.query(`select ops.refresh_install_caps()`);
const plan = (p: string) => db.query(`update ops.accounts set plan = $1 where id = $2`, [p, app.account_id]);
const overSince = (days: number) =>
  db.query(`update ops.accounts set installs_over_since = now() - make_interval(days => $1::int) where id = $2`, [days, app.account_id]);
const state = (user = ann) =>
  as(db, user, async (tx) => (await tx.query<{ installs_counted: number; installs_over_since: string | null; installs_capped: boolean }>(`select * from ops.account_install_state($1)`, [app.account_id])).rows[0]);
const entitlements = () =>
  asService(db, async (tx) => (await tx.query<{ plan: string; installs_capped: boolean }>(`select plan, installs_capped from ops_api.project_entitlements($1)`, [key])).rows[0]);
const cloudSend = (k: string) =>
  failure(() => asService(db, (tx) => tx.query(`select ops_api.push_create_send($1, $2, $3, 'manual', 'cloud', $4, $5)`, [ann, app.id, k, { platform: 'ios', outcomes: ['recommended'] }, { en: { title: 'Update', body: 'Please update.' } }])));

beforeAll(async () => {
  db = await migratedDb();
  ann = await addUser(db, 'ann-cap@example.com');
  bob = await addUser(db, 'bob-cap@example.com');
  app = await createApp(db, ann, 'cap-app');
  key = (await db.query<{ public_key: string }>(`select public_key from ops.projects where id = $1`, [app.id])).rows[0]!.public_key;
  await plan('indie');
});
afterAll(() => db?.close());

describe('install cap (server side)', () => {
  it('under the limit: counted, not over, not capped', async () => {
    await installs(app.id, 5000, 'a');
    await refresh();
    expect(await state()).toMatchObject({ installs_counted: 5000, installs_over_since: null, installs_capped: false });
    expect(await entitlements()).toEqual({ plan: 'indie', installs_capped: false });
  });

  it('over the limit: the grace starts, nothing pauses yet', async () => {
    await installs(app.id, 500, 'b'); // 5,500 of 5,000
    await refresh();
    const s = await state();
    expect(s?.installs_over_since).not.toBeNull();
    expect(s?.installs_capped).toBe(false);
    const first = s?.installs_over_since;
    await refresh();
    expect((await state())?.installs_over_since).toEqual(first); // the grace keeps its start
  });

  it('after 7 days over: capped; screenshots and cloud sends pause', async () => {
    await overSince(7);
    expect(await state()).toMatchObject({ installs_capped: true });
    expect(await entitlements()).toEqual({ plan: 'indie', installs_capped: true });
    const err = await cloudSend('cap-1');
    expect(err?.code).toBe('PT402');
    expect(err?.message).toMatch(/install_cap/);
  });

  it('an upgrade lifts the cap at once; the next count clears the grace', async () => {
    await plan('pro');
    expect(await state()).toMatchObject({ installs_capped: false });
    expect((await cloudSend('cap-2'))?.message ?? '').not.toMatch(/install_cap/);
    await refresh();
    expect((await state())?.installs_over_since).toBeNull();
  });

  it('above 120% of the limit: capped on the first count', async () => {
    await plan('indie');
    await refresh();
    await db.query(`update ops.accounts set installs_over_since = null where id = $1`, [app.account_id]);
    await installs(app.id, 600, 'c'); // 6,100 > 6,000
    await refresh();
    expect(await state()).toMatchObject({ installs_counted: 6100, installs_capped: true });
  });

  it('only the account readers see the state; only the service role reads entitlements by key', async () => {
    expect(await state(bob)).toBeUndefined();
    expect((await failure(() => as(db, ann, (tx) => tx.query(`select * from ops_api.project_entitlements($1)`, [key]))))?.code).toBe('42501');
    expect((await failure(() => as(db, ann, (tx) => tx.query(`select ops.refresh_install_caps()`))))?.code).toBe('42501');
  });

  it('cloud push errors name Indie, not Pro', async () => {
    const free = await addUser(db, 'free-cap@example.com');
    const freeApp = await createApp(db, free, 'cap-free');
    const err = await failure(() =>
      asService(db, (tx) => tx.query(`select ops_api.push_create_send($1, $2, 'k', 'manual', 'cloud', $3, $4)`, [free, freeApp.id, { platform: 'ios', outcomes: ['recommended'] }, { en: { title: 'Update', body: 'Please update.' } }])),
    );
    expect(err?.message).toMatch(/part of Indie and up/);
  });
});
