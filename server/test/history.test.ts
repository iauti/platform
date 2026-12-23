import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addUser, as, createApp, migratedDb, type Db } from './support/db';

let db: Db;
let ann: string;
let project: { id: string; account_id: string };

const ago = (days: number) => `now() - interval '${days} days'`;

beforeAll(async () => {
  db = await migratedDb();
  ann = await addUser(db, 'ann-history@example.com');
  project = await createApp(db, ann, 'history-app');
  // Rows as the edge function writes them (superuser here: no RLS).
  for (const [id, days] of [['report-new-0001', 5], ['report-old-0060', 60], ['report-old-0400', 400]] as const) {
    await db.query(`insert into ops.reports (project_id, id, kind, message, created_at) values ($1, $2, 'bug', 'hi', ${ago(days)})`, [project.id, id]);
    await db.query(`insert into ops.messages (project_id, report_id, author, body, created_at) values ($1, $2, 'user', 'more', ${ago(days)})`, [project.id, id]);
  }
  for (const [id, days] of [['install-new-01', 2], ['install-old-60', 60]] as const) {
    await db.query(
      `insert into ops.installs (project_id, install_id, platform, app_version, first_seen_at, last_seen_at) values ($1, $2, 'ios', '1.0.0', ${ago(days + 1)}, ${ago(days)})`,
      [project.id, id],
    );
    await db.query(`insert into ops.install_days (project_id, install_id, day, platform, app_version) values ($1, $2, (${ago(days)})::date, 'ios', '1.0.0')`, [project.id, id]);
  }
});
afterAll(() => db?.close());

const read = (sql: string, params: unknown[] = []) => as(db, ann, async (tx) => (await tx.query<Record<string, unknown>>(sql, params)).rows);
const setPlan = (plan: string) => db.query(`update ops.accounts set plan = $1 where id = $2`, [plan, project.account_id]);

describe('history window (server side)', () => {
  it('Free: reports, messages, installs and install days older than 30 days are not readable', async () => {
    await setPlan('free');
    expect((await read(`select id from ops.reports order by id`)).map((r) => r.id)).toEqual(['report-new-0001']);
    expect(await read(`select report_id from ops.messages`)).toHaveLength(1);
    expect((await read(`select install_id from ops.installs`)).map((r) => r.install_id)).toEqual(['install-new-01']);
    expect((await read(`select install_id from ops.install_days`)).map((r) => r.install_id)).toEqual(['install-new-01']);
  });

  it('Free: an old report cannot be triaged either', async () => {
    const rows = await read(`update ops.reports set status = 'closed' where id = 'report-old-0060' returning id`);
    expect(rows).toEqual([]);
  });

  it('Free: version_breakdown and daily_active clamp the range to 30 days', async () => {
    const breakdown = await read(`select installs::int from ops.version_breakdown($1, 90)`, [project.id]);
    expect(breakdown).toEqual([{ installs: 1 }]);
    const days = await read(`select distinct day from ops.daily_active($1, 90)`, [project.id]);
    expect(days.length).toBeGreaterThan(0);
    const oldest = await read(`select min(day) < current_date - 30 as too_old from ops.daily_active($1, 366)`, [project.id]);
    expect(oldest[0]!.too_old).toBe(false);
  });

  it('Pro: a year shows, older stays hidden', async () => {
    await setPlan('pro');
    expect((await read(`select id from ops.reports order by id`)).map((r) => r.id)).toEqual(['report-new-0001', 'report-old-0060']);
    expect(await read(`select installs::int from ops.version_breakdown($1, 90)`, [project.id])).toEqual([{ installs: 2 }]);
    await setPlan('free');
  });

  it('rows are kept: the service role still reads all of them', async () => {
    const { rows } = await db.query(`select id from ops.reports where project_id = $1`, [project.id]);
    expect(rows).toHaveLength(3);
  });

  it('platform admins are not limited', async () => {
    const op = await addUser(db, 'operator@example.com');
    await db.query(`insert into ops.admins (email) values ('operator@example.com')`);
    const rows = await as(db, op, async (tx) => (await tx.query(`select id from ops.reports where project_id = $1`, [project.id])).rows);
    expect(rows).toHaveLength(3);
  });
});
