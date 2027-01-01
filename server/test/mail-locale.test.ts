import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addUser, as, asService, createApp, failure, migratedDb, type Db } from './support/db';

let db: Db;
let ann: string;
let bob: string;
let app: { id: string; account_id: string };

const setLocale = (user: string, meta: unknown) => db.query(`update auth.users set raw_user_meta_data = $1::jsonb where id = $2`, [meta === null ? null : JSON.stringify(meta), user]);

beforeAll(async () => {
  db = await migratedDb();
  ann = await addUser(db, 'ann-locale@example.com');
  bob = await addUser(db, 'bob-locale@example.com');
  app = await createApp(db, ann, 'locale-app');
  await db.query(`insert into ops.members (project_id, user_id, role) values ($1, $2, 'member')`, [app.id, bob]);
  await db.query(`update ops.accounts set plan = 'pro' where id = $1`, [app.account_id]);
});
afterAll(() => db?.close());

describe('the language mails go out in (auth user metadata `locale`)', () => {
  it('reads German from the metadata, English otherwise', async () => {
    const cases: [unknown, string][] = [[{ locale: 'de' }, 'de'], [{ locale: 'de-AT' }, 'de'], [{ locale: 'DE' }, 'de'], [{ locale: 'en' }, 'en'], [{ locale: 'fr' }, 'en'], [{ locale: 3 }, 'en'], [{}, 'en'], [null, 'en']];
    for (const [meta, want] of cases) {
      const { rows } = await db.query<{ l: string }>(`select ops.mail_locale($1::jsonb) l`, [meta === null ? null : JSON.stringify(meta)]);
      expect([meta, rows[0]!.l]).toEqual([meta, want]);
    }
  });

  it('the project directory gives each member their own', async () => {
    await setLocale(ann, { locale: 'de' });
    await setLocale(bob, null);
    const rows = await asService(db, async (tx) => (await tx.query<{ email: string; locale: string }>(`select email, locale from ops_api.notification_project($1)`, [app.id])).rows);
    expect(rows).toEqual([
      { email: 'ann-locale@example.com', locale: 'de' },
      { email: 'bob-locale@example.com', locale: 'en' },
    ]);
  });

  it('the account directory gives the owner’s', async () => {
    const row = await asService(db, async (tx) => (await tx.query<{ email: string; locale: string; usage: boolean | null }>(`select email, locale, usage from ops_api.notification_account($1)`, [app.account_id])).rows[0]);
    expect(row).toEqual({ email: 'ann-locale@example.com', locale: 'de', usage: null });
  });

  it('an invite mail carries the inviter’s', async () => {
    const inv = await asService(db, async (tx) => (await tx.query<{ invite_id: string }>(`select * from ops_api.team_create_invite($1, $2, $3)`, [ann, app.id, 'cat-locale@example.com'])).rows[0]!);
    const row = await asService(db, async (tx) => (await tx.query(`select email, inviter_email, inviter_locale from ops_api.invite_mail($1)`, [inv.invite_id])).rows[0]);
    expect(row).toEqual({ email: 'cat-locale@example.com', inviter_email: 'ann-locale@example.com', inviter_locale: 'de' });
  });

  it('the lookups stay service-only', async () => {
    for (const sql of [`select * from ops_api.notification_project($1)`, `select * from ops_api.notification_account($1)`, `select * from ops_api.invite_mail($1)`]) {
      expect(await failure(() => as(db, ann, (tx) => tx.query(sql, [app.id])))).toMatchObject({ code: '42501' });
    }
  });
});
