import { rpcBillingStore, type RpcClient } from '@iauti/platform-billing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addUser, as, asService, createApp, failure, migratedDb, type Db } from './support/db';

let db: Db;
let owner: string;
let member: string;
let stranger: string;
let account: string;

/** The billing store's RPC client over PGlite as service_role: named arguments, like PostgREST. */
const serviceRpc = (): RpcClient => ({
  rpc: async (fn, args = {}) => {
    const names = Object.keys(args);
    const values = names.map((k) => {
      const v = args[k];
      return v !== null && typeof v === 'object' ? JSON.stringify(v) : v;
    });
    try {
      const rows = await asService(db, async (tx) => (await tx.query<Record<string, unknown>>(`select * from ops_api.${fn}(${names.map((k, i) => `${k} => $${i + 1}`).join(', ')})`, values)).rows);
      // PostgREST answers JSON: timestamps arrive as strings.
      return { data: JSON.parse(JSON.stringify(rows)), error: null };
    } catch (err) {
      return { data: null, error: { code: (err as { code?: string }).code, message: (err as Error).message } };
    }
  },
});

beforeAll(async () => {
  db = await migratedDb();
  owner = await addUser(db, 'owner-wd@example.com');
  member = await addUser(db, 'member-wd@example.com');
  stranger = await addUser(db, 'stranger-wd@example.com');
  const p = await createApp(db, owner, 'wd-app');
  account = p.account_id;
  await db.query(`insert into ops.members (project_id, user_id, role) values ($1, $2, 'member')`, [p.id, member]);
});
afterAll(() => db?.close());

const claim = (over: Record<string, unknown> = {}) =>
  rpcBillingStore(serviceRpc()).claimWithdrawal({
    accountId: account,
    subscriptionId: 'sub_wd',
    name: 'Ana Popescu',
    email: 'ana@example.com',
    plan: 'pro',
    interval: 'month',
    subscriptionStartedAt: '2026-12-20T09:00:00Z',
    receivedAt: '2026-12-23T09:00:00Z',
    ...over,
  });

describe('ops.accounts.subscription_started_at', () => {
  it('the webhook writes it through billing_update_account; members may read it', async () => {
    const store = rpcBillingStore(serviceRpc());
    await store.updateAccount(account, { plan: 'pro', stripeSubscriptionId: 'sub_wd', subscriptionStatus: 'active', subscriptionStartedAt: '2026-12-20T09:00:00.000Z' });
    expect((await store.findAccount({ accountId: account }))?.subscriptionStartedAt).toMatch(/^2026-12-20/);
    const rows = await as(db, member, async (tx) => (await tx.query<{ subscription_started_at: Date }>(`select subscription_started_at from ops.accounts where id = $1`, [account])).rows);
    expect(rows[0]!.subscription_started_at.toISOString()).toBe('2026-12-20T09:00:00.000Z');
    await store.updateAccount(account, { priceLookupKey: 'pro_monthly_eur' });
    expect((await store.findAccount({ accountId: account }))?.subscriptionStartedAt).toMatch(/^2026-12-20/);
  });
});

describe('ops.withdrawals', () => {
  it('a claim records it once per subscription; a second claim returns the first row', async () => {
    const first = await claim();
    expect(first).toMatchObject({ accountId: account, subscriptionId: 'sub_wd', status: 'pending', name: 'Ana Popescu', interval: 'month', refundAmount: null });
    const second = await claim({ name: 'Someone Else', receivedAt: '2026-12-25T09:00:00Z' });
    expect(second.id).toBe(first.id);
    expect(second.name).toBe('Ana Popescu');
    expect(new Date(second.receivedAt).toISOString()).toBe('2026-12-23T09:00:00.000Z');
  });

  it('completing it stores the refund once', async () => {
    const store = rpcBillingStore(serviceRpc());
    const w = (await store.latestWithdrawal(account))!;
    const done = await store.completeWithdrawal(w.id, { refundAmount: 1655, currency: 'eur', refundId: 're_1' });
    expect(done).toMatchObject({ status: 'completed', refundAmount: 1655, currency: 'eur', refundId: 're_1' });
    const again = await store.completeWithdrawal(w.id, { refundAmount: 1, currency: 'eur', refundId: 're_2' });
    expect(again).toMatchObject({ refundAmount: 1655, refundId: 're_1' });
  });

  it('another account cannot claim the same subscription', async () => {
    const other = await asService(db, async (tx) => (await tx.query<{ id: string }>(`select id from ops.ensure_account($1)`, [stranger])).rows[0]!.id);
    await expect(claim({ accountId: other })).rejects.toThrow(/23505/);
  });

  it('the owner reads their own row; members and others see nothing and nobody writes', async () => {
    const mine = await as(db, owner, async (tx) => (await tx.query(`select name, refund_amount from ops.withdrawals`)).rows);
    expect(mine).toEqual([{ name: 'Ana Popescu', refund_amount: 1655 }]);
    for (const user of [member, stranger]) {
      expect(await as(db, user, async (tx) => (await tx.query(`select * from ops.withdrawals`)).rows)).toEqual([]);
    }
    const insert = await failure(() => as(db, owner, (tx) => tx.query(`insert into ops.withdrawals (account_id, stripe_subscription_id, name, email) values ($1, 'sub_x', 'x', 'x@y.z')`, [account])));
    expect(insert?.code).toBe('42501');
    const update = await failure(() => as(db, owner, (tx) => tx.query(`update ops.withdrawals set refund_amount = 0`)));
    expect(update?.code).toBe('42501');
    expect((await failure(() => as(db, null, (tx) => tx.query(`select * from ops.withdrawals`))))?.code).toBe('42501');
  });

  it('only service_role calls the functions', async () => {
    for (const sql of [`select ops_api.billing_latest_withdrawal($1)`, `select ops_api.billing_claim_withdrawal($1, 's', 'n', 'e@x.y', 'pro', 'month', now(), now())`]) {
      expect((await failure(() => as(db, owner, (tx) => tx.query(sql, [account]))))?.code).toBe('42501');
    }
  });

  it('the record outlives the account (the seller keeps it)', async () => {
    await db.query(`delete from auth.users where id = $1`, [owner]);
    const rows = await db.query<{ account_id: string | null; refund_amount: number }>(`select account_id, refund_amount from ops.withdrawals where stripe_subscription_id = 'sub_wd'`);
    expect(rows.rows).toEqual([{ account_id: null, refund_amount: 1655 }]);
  });
});
