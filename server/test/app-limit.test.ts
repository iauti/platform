import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addUser, as, createApp, failure, migratedDb, type Db } from './support/db';

let db: Db;
beforeAll(async () => {
  db = await migratedDb();
});
afterAll(() => db?.close());

describe('app limit', () => {
  it('create_app locks the owner’s account row FOR UPDATE in its own transaction', async () => {
    const ann = await addUser(db, 'lock@example.com');
    // PGlite has one connection, so two transactions cannot race here. What makes the race safe
    // is an exclusive row lock on the account: a second create_app for the same account waits
    // behind it until this one commits. The tuple's lock bits say which lock was taken (the
    // projects → accounts foreign key alone takes only a KEY SHARE lock, which does not wait).
    const flags = await as(db, ann, async (tx) => {
      const { rows } = await tx.query<{ account_id: string }>(`select account_id from ops.create_app('lock-app', 'Lock')`);
      await tx.exec('reset role');
      const res = await tx.query<{ flags: string[] }>(
        `select (heap_tuple_infomask_flags(t_infomask, t_infomask2)).raw_flags flags
           from heap_page_items(get_raw_page('ops.accounts', 0)) h
           join ops.accounts a on a.ctid = ('(0,' || h.lp || ')')::tid
          where a.id = $1`,
        [rows[0]!.account_id],
      );
      return res.rows[0]?.flags ?? [];
    });
    expect(flags).toContain('HEAP_XMAX_EXCL_LOCK');
  });

  it('check_app_limit is volatile (FOR UPDATE is refused in a stable function)', async () => {
    const { rows } = await db.query<{ provolatile: string }>(`select provolatile from pg_proc where oid = 'ops.check_app_limit(uuid)'::regprocedure`);
    expect(rows[0]!.provolatile).toBe('v');
  });

  it('a second app on Free is refused with PT402', async () => {
    const bob = await addUser(db, 'bob-limit@example.com');
    await createApp(db, bob, 'bob-one');
    const err = await failure(() => createApp(db, bob, 'bob-two'));
    expect(err).toMatchObject({ code: 'PT402' });
  });

  it('Pro has no app limit', async () => {
    const cat = await addUser(db, 'cat-limit@example.com');
    const first = await createApp(db, cat, 'cat-one');
    await db.query(`update ops.accounts set plan = 'pro' where id = $1`, [first.account_id]);
    expect(await failure(() => createApp(db, cat, 'cat-two'))).toBeNull();
  });

  it('nobody calls check_app_limit directly', async () => {
    const dan = await addUser(db, 'dan-limit@example.com');
    const err = await failure(() => as(db, dan, (tx) => tx.query(`select ops.check_app_limit(gen_random_uuid())`)));
    expect(err?.code).toBe('42501');
  });
});
