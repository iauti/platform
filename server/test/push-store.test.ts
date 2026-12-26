/**
 * The `push` edge function's store (rpcPushStore) over the real ops_api functions, with the send
 * loop and fake senders: what TypeScript sends and reads matches what the SQL takes and returns.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { deliverSend, rpcPushStore, type DeliveryResult, type Outgoing, type RpcClient, type Sender } from '@iauti/platform-push';
import { addUser, as, asService, createApp, migratedDb, type Db } from './support/db';

let db: Db;
let owner: string;
let app: { id: string; account_id: string };

const HEX = 'b1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90';

/** supabase-js `rpc` as PostgREST answers it (rows for set-returning functions), over PGlite as service_role. */
function pgliteRpc(): RpcClient {
  return {
    async rpc(fn, args = {}) {
      const names = Object.keys(args);
      const meta = await db.query<{ retset: boolean; isvoid: boolean }>(
        `select p.proretset retset, p.prorettype = 'void'::regtype isvoid from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'ops_api' and p.proname = $1`,
        [fn],
      );
      const { retset, isvoid } = meta.rows[0]!;
      const call = `ops_api.${fn}(${names.map((n, i) => `${n} => $${i + 1}`).join(', ')})`;
      const params = names.map((n) => (args[n] !== null && typeof args[n] === 'object' ? JSON.stringify(args[n]) : args[n]));
      try {
        return await asService(db, async (tx) => {
          if (retset) return { data: (await tx.query(`select * from ${call}`, params)).rows, error: null };
          const r = (await tx.query<{ r: unknown }>(`select ${call} r`, params)).rows[0]!.r;
          return { data: isvoid ? null : r, error: null };
        });
      } catch (err) {
        return { data: null, error: { code: (err as { code?: string }).code, message: (err as Error).message } };
      }
    },
  };
}

async function checkIn(installId: string, identity: Record<string, unknown>) {
  const key = (await db.query<{ public_key: string }>(`select public_key from ops.projects where id = $1`, [app.id])).rows[0]!.public_key;
  const snapshot = {
    installId,
    app: { id: 'store-app', platform: 'ios', version: '1.0.0', locale: 'de-AT', installSource: 'testflight' },
    sessions: 1,
    update: { outcome: 'recommended', target: '2.0.0' },
    identity,
  };
  await asService(db, (tx) => tx.query(`select ops_api.check_in($1, $2)`, [key, snapshot]));
}

function recordingSender(provider: Sender['provider'], decide: (o: Outgoing) => DeliveryResult['status']) {
  const seen: Outgoing[] = [];
  const sender: Sender = {
    provider,
    async send(batch) {
      seen.push(...batch);
      return batch.map((o) => {
        const status = decide(o);
        return status === 'sent' ? { installId: o.recipient.installId, status } : { installId: o.recipient.installId, status, error: 'Unregistered' };
      });
    },
  };
  return { sender, seen };
}

beforeAll(async () => {
  db = await migratedDb();
  owner = await addUser(db, 'owner-store@example.com');
  app = await createApp(db, owner, 'store-app');
  await db.query(`update ops.accounts set plan = 'pro' where id = $1`, [app.account_id]);
  const manifest = { schemaVersion: 1, platforms: { ios: { latest: '2.0.0', storeUrl: 'https://apps.apple.com/app/id9', message: { en: { title: 'v2', body: 'Out now.' } } } } };
  await as(db, owner, (tx) => tx.query(`select ops.publish_manifest($1, $2, 1)`, [app.id, manifest]));
  await checkIn('store-ios-1', { pushToken: HEX, userId: 'user-1' });
  await checkIn('store-ios-2', { pushToken: HEX.replace('b1', 'c1') });
  await checkIn('store-expo-1', { pushToken: 'ExponentPushToken[store]' });
});
afterAll(() => db?.close());

describe('rpcPushStore over ops_api', () => {
  it('saves and reads back sealed credentials; refusals carry their SQLSTATE', async () => {
    const store = rpcPushStore(pgliteRpc());
    await store.saveProvider(owner, app.id, 'apns', 'v1.sealed.apns', { keyId: 'KEY1234567' });
    await store.saveProvider(owner, app.id, 'expo', 'v1.sealed.expo', { accessToken: false });
    expect((await store.providers(app.id)).sort((a, b) => a.provider.localeCompare(b.provider))).toEqual([
      { provider: 'apns', secret: 'v1.sealed.apns', summary: { keyId: 'KEY1234567' } },
      { provider: 'expo', secret: 'v1.sealed.expo', summary: { accessToken: false } },
    ]);
    const stranger = await addUser(db, 'stranger-store@example.com');
    await expect(store.saveProvider(stranger, app.id, 'apns', 'x', {})).rejects.toMatchObject({ code: 'PT403' });
    const bad = { userId: owner, projectId: app.id, idempotencyKey: 'bad', kind: 'manual' as const, via: 'cloud' as const, audience: { platform: 'ios' }, message: { en: { title: 'a', body: 'b' } } };
    await expect(store.createSend(bad)).rejects.toMatchObject({ code: '22023', reason: expect.stringContaining('audience') });
  });

  it('a whole send: claim, deliver per provider, record, finish, then the weekly cap', async () => {
    const store = rpcPushStore(pgliteRpc());
    const input = {
      userId: owner,
      projectId: app.id,
      idempotencyKey: 'manual:e2e',
      kind: 'manual' as const,
      via: 'cloud' as const,
      audience: { platform: 'ios', outcomes: ['recommended' as const] },
      message: { en: { title: 'Update', body: 'Now.' }, de: { title: 'Update', body: 'Jetzt.' } },
    };
    const created = await store.createSend(input);
    expect(created).toMatchObject({ created: true, status: 'sending', matched: 3 });
    expect(await store.sendContext(created.id)).toMatchObject({ projectId: app.id, projectSlug: 'store-app', via: 'cloud', platform: 'ios', message: input.message });

    const apns = recordingSender('apns', (o) => (o.recipient.installId === 'store-ios-2' ? 'invalid' : 'sent'));
    const expo = recordingSender('expo', () => 'sent');
    const senders = async () =>
      new Map<Sender['provider'], Sender>([
        ['apns', apns.sender],
        ['expo', expo.sender],
      ]);
    expect(await deliverSend({ store, senders }, created.id)).toEqual({ sendId: created.id, status: 'done', claimed: 3, sent: 2, failed: 0, invalid: 1 });

    const ios1 = apns.seen.find((o) => o.recipient.installId === 'store-ios-1')!;
    expect(ios1.recipient).toMatchObject({
      userId: 'user-1',
      pushToken: HEX,
      tokenType: 'apns',
      platform: 'ios',
      version: '1.0.0',
      target: '2.0.0',
      storeUrl: 'https://apps.apple.com/app/id9',
      locale: 'de-AT',
      installSource: 'testflight',
      provider: 'apns',
    });
    expect(ios1.recipient.installHash).toMatch(/^[0-9a-f]{64}$/);
    expect(ios1.text.body).toBe('Jetzt.');
    expect(ios1.data).toEqual({ iauti: { type: 'update', target: '2.0.0', storeUrl: 'https://apps.apple.com/app/id9' } });
    expect(expo.seen.map((o) => o.recipient.tokenType)).toEqual(['expo']);

    const row = (await db.query(`select status, claimed, sent, failed, invalid from ops.push_sends where id = $1`, [created.id])).rows[0];
    expect(row).toEqual({ status: 'done', claimed: 3, sent: 2, failed: 0, invalid: 1 });
    const cleared = (await db.query<{ push_token: string | null }>(`select push_token from ops.installs where project_id = $1 and install_id = 'store-ios-2'`, [app.id])).rows[0];
    expect(cleared!.push_token).toBeNull();

    // The same key: the finished send comes back. A new key finds everyone capped for the week.
    expect(await store.createSend(input)).toMatchObject({ id: created.id, created: false, status: 'done' });
    const next = await store.createSend({ ...input, idempotencyKey: 'manual:e2e-2' });
    expect(await deliverSend({ store, senders }, next.id)).toMatchObject({ claimed: 0, status: 'done' });
  });

  it('automatic candidates read back with the manifest message', async () => {
    const store = rpcPushStore(pgliteRpc());
    await as(db, owner, (tx) => tx.query(`select ops.push_save_settings($1, 3, null)`, [app.id]));
    await db.query(`update ops.manifest_history set published_at = now() - interval '4 days' where project_id = $1`, [app.id]);
    expect(await store.autoCandidates()).toEqual([
      { projectId: app.id, platform: 'ios', kind: 'new_version', version: '2.0.0', message: { en: { title: 'v2', body: 'Out now.' } } },
    ]);
  });
});
