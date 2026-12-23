import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addUser, as, asService, createApp, failure, migratedDb, type Db } from './support/db';

let db: Db;
let ann: string;
let bob: string;
let annApp: { id: string; account_id: string };
let bobApp: { id: string; account_id: string };

async function installs(project: string, count: number, daysAgo = 1) {
  await db.query(
    `insert into ops.installs (project_id, install_id, platform, app_version, first_seen_at, last_seen_at)
     select $1, 'install-' || $3::int || '-' || g, 'ios', '1.0.0', now() - interval '50 days', now() - make_interval(days => $3::int)
     from generate_series(1, $2::int) g`,
    [project, count, daysAgo],
  );
}

beforeAll(async () => {
  db = await migratedDb();
  ann = await addUser(db, 'ann-usage@example.com');
  bob = await addUser(db, 'bob-usage@example.com');
  annApp = await createApp(db, ann, 'usage-ann');
  bobApp = await createApp(db, bob, 'usage-bob');
  await installs(annApp.id, 850);
  await installs(annApp.id, 500, 45); // outside the 30 days: not counted
  await installs(bobApp.id, 100);
});
afterAll(() => db?.close());

const candidates = (plan: string, min: number) =>
  asService(db, async (tx) => (await tx.query<{ account_id: string; active_installs: number }>(`select account_id, active_installs::int from ops_api.usage_candidates($1, $2)`, [plan, min])).rows);

describe('usage alerts (server side)', () => {
  it('candidates are accounts on the plan from the threshold, counting the last 30 days', async () => {
    expect(await candidates('free', 800)).toEqual([{ account_id: annApp.account_id, active_installs: 850 }]);
    expect(await candidates('free', 50)).toHaveLength(2);
    expect(await candidates('pro', 1)).toEqual([]);
  });

  it('only the service role may list candidates', async () => {
    expect((await failure(() => as(db, ann, (tx) => tx.query(`select * from ops_api.usage_candidates('free', 1)`))))?.code).toBe('42501');
  });

  it('the owner switch: on without a row, off once switched off in a project', async () => {
    const account = () =>
      asService(db, async (tx) => (await tx.query<{ usage: boolean | null; email: string }>(`select usage, email from ops_api.notification_account($1)`, [annApp.account_id])).rows[0]);
    expect(await account()).toEqual({ usage: null, email: 'ann-usage@example.com' });
    await as(db, ann, (tx) =>
      tx.query(`insert into ops.notification_preferences (project_id, user_id, feedback, replies, usage) values ($1, $2, true, true, false)`, [annApp.id, ann]),
    );
    expect((await account())?.usage).toBe(false);
    await as(db, ann, (tx) => tx.query(`update ops.notification_preferences set usage = true where project_id = $1 and user_id = $2`, [annApp.id, ann]));
    expect((await account())?.usage).toBe(true);
  });

  it('the trigger without vault or pg_net does nothing and does not fail', async () => {
    await db.query(`select ops.trigger_usage_alerts()`);
    expect((await failure(() => as(db, ann, (tx) => tx.query(`select ops.trigger_usage_alerts()`))))?.code).toBe('42501');
  });
});
