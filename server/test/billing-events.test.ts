import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { asService, failure, migratedDb, type Db } from './support/db';

let db: Db;
beforeAll(async () => {
  db = await migratedDb();
});
afterAll(() => db?.close());

const call = (sql: string, params: unknown[] = []) => asService(db, async (tx) => (await tx.query<Record<string, unknown>>(sql, params)).rows);
const seen = async (id: string) => (await call(`select ops_api.billing_event_seen($1) seen`, [id]))[0]!.seen;
const row = async (id: string) => (await db.query(`select status, attempts from ops.billing_events where id = $1`, [id])).rows[0];

describe('ops.billing_events', () => {
  it('logs unknown-account deliveries without counting them as processed', async () => {
    await call(`select ops_api.billing_log_unknown('evt_u', 'customer.subscription.updated')`);
    await call(`select ops_api.billing_log_unknown('evt_u', 'customer.subscription.updated')`);
    expect(await row('evt_u')).toEqual({ status: 'unknown_account', attempts: 2 });
    expect(await seen('evt_u')).toBe(false);
  });

  it('a later successful delivery marks it applied; logging it again changes nothing', async () => {
    await call(`select ops_api.billing_mark_event('evt_u', 'customer.subscription.updated')`);
    expect(await seen('evt_u')).toBe(true);
    await call(`select ops_api.billing_log_unknown('evt_u', 'customer.subscription.updated')`);
    expect(await row('evt_u')).toMatchObject({ status: 'applied' });
  });

  it('only service_role may call it', async () => {
    const err = await failure(() => db.transaction(async (tx) => {
      await tx.exec('set local role authenticated');
      await tx.query(`select ops_api.billing_log_unknown('x', 'y')`);
    }));
    expect(err?.code).toBe('42501');
  });
});
