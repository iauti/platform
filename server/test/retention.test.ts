import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addUser, as, asService, createApp, failure, migratedDb, type Db } from './support/db';

let db: Db;
let app: { id: string; account_id: string };
let owner: string;

const ago = (days: number) => `now() - interval '${days} days'`;

beforeAll(async () => {
  db = await migratedDb();
  owner = await addUser(db, 'retention@example.com');
  app = await createApp(db, owner, 'retention');
  const p = app.id;
  await db.query(
    `insert into ops.reports (project_id, id, kind, message, attachments, created_at) values
       ($1, 'old-quiet-1', 'bug', 'old', '[{"url":"storage://appops-attachments/x"}]', ${ago(400)}),
       ($1, 'old-but-replied', 'bug', 'old', '[]', ${ago(400)}),
       ($1, 'old-no-files', 'idea', 'old', '[]', ${ago(500)}),
       ($1, 'recent-report', 'bug', 'new', '[]', ${ago(10)})`,
    [p],
  );
  await db.query(
    `insert into ops.messages (project_id, report_id, author, body, created_at) values
       ($1, 'old-quiet-1', 'user', 'hi', ${ago(399)}),
       ($1, 'old-but-replied', 'team', 'still here', ${ago(20)})`,
    [p],
  );
  await db.query(
    `insert into ops.installs (project_id, install_id, platform, app_version, first_seen_at, last_seen_at) values
       ($1, 'install-stale', 'ios', '1.0.0', ${ago(600)}, ${ago(420)}),
       ($1, 'install-active', 'ios', '1.0.0', ${ago(600)}, ${ago(1)})`,
    [p],
  );
  await db.query(
    `insert into ops.install_days (project_id, install_id, day, platform, app_version) values
       ($1, 'install-stale', (${ago(420)})::date, 'ios', '1.0.0'),
       ($1, 'install-active', current_date, 'ios', '1.0.0')`,
    [p],
  );
  await db.query(`insert into ops.push_cooldowns (project_id, install_id, last_sent_at) values ($1, 'install-stale', ${ago(420)}), ($1, 'install-active', ${ago(40)})`, [p]);
});
afterAll(() => db?.close());

const sweep = (days?: number) =>
  asService(db, async (tx) => (await tx.query<{ r: Record<string, unknown> }>(days === undefined ? `select ops_api.retention_sweep() r` : `select ops_api.retention_sweep(${days}) r`)).rows[0]!.r);

describe('retention sweep', () => {
  it('only the service role may run it', async () => {
    expect((await failure(() => as(db, owner, (tx) => tx.query('select ops_api.retention_sweep()'))))?.message).toMatch(/permission denied/);
  });

  it('deletes threads, installs and day counts older than 13 months, keeps the rest', async () => {
    const r = await sweep();
    expect(r).toMatchObject({ reports: 2, installs: 1, installDays: 1, pushCooldowns: 1 });
    expect(r.folders).toEqual([`${app.id}/old-quiet-1`]);
    const ids = (await db.query<{ id: string }>(`select id from ops.reports order by id`)).rows.map((x) => x.id);
    expect(ids).toEqual(['old-but-replied', 'recent-report']);
    expect((await db.query(`select 1 from ops.messages where report_id = 'old-quiet-1'`)).rows).toHaveLength(0);
    expect((await db.query<{ install_id: string }>(`select install_id from ops.installs`)).rows.map((x) => x.install_id)).toEqual(['install-active']);
    expect((await db.query(`select 1 from ops.push_cooldowns`)).rows).toHaveLength(0);
  });

  it('never keeps less than 395 days, whatever it is asked', async () => {
    await db.query(`insert into ops.reports (project_id, id, kind, message, created_at) values ($1, 'two-hundred', 'bug', 'x', ${ago(200)})`, [app.id]);
    expect(await sweep(30)).toMatchObject({ reports: 0 });
  });
});
