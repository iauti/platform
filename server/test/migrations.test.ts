import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addUser, as, createApp, migratedDb, type Db } from './support/db';

let db: Db;
beforeAll(async () => {
  db = await migratedDb();
});
afterAll(() => db?.close());

describe('migrations', () => {
  it('apply in order on a fresh database', async () => {
    const { rows } = await db.query<{ n: number }>(`select count(*)::int n from pg_namespace where nspname in ('ops', 'ops_api')`);
    expect(rows[0]!.n).toBe(2);
  });
  it('a signed-in user creates an app and sees only their own', async () => {
    const ann = await addUser(db, 'ann@example.com');
    const bob = await addUser(db, 'bob@example.com');
    const p = await createApp(db, ann, 'ann-app');
    expect(p.account_id).toBeTruthy();
    const seen = (u: string) => as(db, u, async (tx) => (await tx.query<{ slug: string }>(`select slug from ops.projects`)).rows.map((r) => r.slug));
    expect(await seen(ann)).toEqual(['ann-app']);
    expect(await seen(bob)).toEqual([]);
  });
});
