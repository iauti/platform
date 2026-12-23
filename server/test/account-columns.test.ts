import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addUser, as, createApp, failure, migratedDb, type Db } from './support/db';

let db: Db;
let owner: string;
let member: string;
let account: string;

beforeAll(async () => {
  db = await migratedDb();
  owner = await addUser(db, 'owner-cols@example.com');
  member = await addUser(db, 'member-cols@example.com');
  const p = await createApp(db, owner, 'cols-app');
  account = p.account_id;
  await db.query(`insert into ops.members (project_id, user_id, role) values ($1, $2, 'member')`, [p.id, member]);
  await db.query(`update ops.accounts set plan = 'pro', stripe_customer_id = 'cus_secret', stripe_subscription_id = 'sub_secret', subscription_status = 'active' where id = $1`, [account]);
});
afterAll(() => db?.close());

describe('ops.accounts columns', () => {
  it('a member reads the plan and has_billing, not the Stripe ids', async () => {
    const rows = await as(db, member, async (tx) => (await tx.query(`select plan, has_billing, subscription_status from ops.accounts where id = $1`, [account])).rows);
    expect(rows).toEqual([{ plan: 'pro', has_billing: true, subscription_status: 'active' }]);
    for (const column of ['stripe_customer_id', 'stripe_subscription_id', 'stripe_event_at', '*']) {
      const err = await failure(() => as(db, member, (tx) => tx.query(`select ${column} from ops.accounts where id = $1`, [account])));
      expect(err?.code, column).toBe('42501');
    }
  });

  it('the owner gets their own ids from my_account()', async () => {
    const rows = await as(db, owner, async (tx) => (await tx.query(`select stripe_customer_id from ops.my_account()`)).rows);
    expect(rows).toEqual([{ stripe_customer_id: 'cus_secret' }]);
  });

  it('my_account() is always the caller’s own account', async () => {
    const rows = await as(db, member, async (tx) => (await tx.query<{ id: string; stripe_customer_id: string | null }>(`select id, stripe_customer_id from ops.my_account()`)).rows);
    expect(rows[0]!.id).not.toBe(account);
    expect(rows[0]!.stripe_customer_id).toBeNull();
  });
});
