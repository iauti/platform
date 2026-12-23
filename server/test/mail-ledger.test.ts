import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addUser, as, asService, createApp, failure, migratedDb, type Db } from './support/db';

let db: Db;
beforeAll(async () => {
  db = await migratedDb();
});
afterAll(() => db?.close());

const claim = (key: string) => asService(db, async (tx) => (await tx.query<{ c: boolean }>(`select ops_api.mail_claim($1, 'payment-failed') c`, [key])).rows[0]!.c);

describe('mail ledger', () => {
  it('the first claim of a key wins, every later one loses', async () => {
    expect(await claim('payment-failed:a1:2026-12-23:email:u1')).toBe(true);
    expect(await claim('payment-failed:a1:2026-12-23:email:u1')).toBe(false);
    expect(await claim('payment-failed:a1:2026-12-24:email:u1')).toBe(true);
  });

  it('a released key can be claimed again', async () => {
    await asService(db, (tx) => tx.query(`select ops_api.mail_release($1)`, ['payment-failed:a1:2026-12-23:email:u1']));
    expect(await claim('payment-failed:a1:2026-12-23:email:u1')).toBe(true);
  });

  it('members cannot read or write it', async () => {
    const u = await addUser(db, 'ledger@example.com');
    expect((await failure(() => as(db, u, (tx) => tx.query(`select * from ops.mail_log`))))?.code).toBe('42501');
  });

  it('thread_reply_v2 returns the new message id', async () => {
    const u = await addUser(db, 'thread@example.com');
    const p = await createApp(db, u, 'thread-app');
    const { rows } = await db.query<{ public_key: string }>(`select public_key from ops.projects where id = $1`, [p.id]);
    await db.query(`insert into ops.reports (project_id, id, kind, message) values ($1, 'report-0001', 'bug', 'hi')`, [p.id]);
    const { rows: t } = await db.query<{ thread_token: string }>(`select thread_token from ops.reports where id = 'report-0001'`);
    const out = await asService(db, async (tx) => (await tx.query<{ r: { message_id: string; report_id: string } }>(`select ops_api.thread_reply_v2($1, $2, 'thanks') r`, [rows[0]!.public_key, t[0]!.thread_token])).rows[0]!.r);
    expect(out.report_id).toBe('report-0001');
    expect(out.message_id).toMatch(/^[0-9a-f-]{36}$/);
  });
});
