import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addUser, as, asService, createApp, failure, migratedDb, type Db } from './support/db';

const conformance = (name: string) =>
  JSON.parse(readFileSync(fileURLToPath(new URL(`../../spec/conformance/${name}`, import.meta.url)), 'utf8'));

let db: Db;
let owner: string;
let member: string;
let stranger: string;
let app: { id: string; account_id: string };
let key: string;
let freeOwner: string;
let freeApp: { id: string; account_id: string };

const HEX = 'a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90';
const MESSAGE = { en: { title: 'Update available', body: 'Version 2.0 is out.' } };
const OUTDATED = { platform: 'ios', outcomes: ['recommended', 'required'] };

async function checkIn(installId: string, opts: { platform?: string; version?: string; outcome?: string; token?: string | null; tokenType?: string; target?: string; locale?: string; userId?: string } = {}) {
  const snapshot = {
    installId,
    app: { id: 'push-app', platform: opts.platform ?? 'ios', version: opts.version ?? '1.0.0', locale: opts.locale ?? 'de-AT', installSource: 'appstore' },
    sessions: 1,
    firstSeenAt: '2026-12-01T00:00:00Z',
    ...(opts.outcome ? { update: { outcome: opts.outcome, ...(opts.target ? { target: opts.target } : {}) } } : {}),
    ...(opts.token === null ? {} : { identity: { pushToken: opts.token ?? HEX, ...(opts.tokenType ? { pushTokenType: opts.tokenType } : {}), ...(opts.userId ? { userId: opts.userId } : {}) } }),
  };
  await asService(db, (tx) => tx.query(`select ops_api.check_in($1, $2)`, [key, snapshot]));
}

const rpc = <T>(user: string, sql: string, params: unknown[] = []) => as(db, user, async (tx) => (await tx.query<{ r: T }>(sql, params)).rows[0]!.r);
const svc = <T>(sql: string, params: unknown[] = []) => asService(db, async (tx) => (await tx.query<{ r: T }>(sql, params)).rows[0]!.r);
const count = (audience: unknown, via = 'cloud') =>
  rpc<Record<string, number>>(owner, `select ops.push_audience_count($1, $2, $3) r`, [app.id, audience, via]);
const createSend = (sendKey: string, via = 'cloud', audience: unknown = OUTDATED, message: unknown = MESSAGE, user: string | null = owner, kind = 'manual') =>
  svc<{ id: string; created: boolean; matched: number }>(`select ops_api.push_create_send($1, $2, $3, $4, $5, $6, $7) r`, [user, app.id, sendKey, kind, via, audience, message]);
const claim = (send: string, limit = 500) =>
  asService(db, async (tx) => (await tx.query<{ install_id: string; install_hash: string; provider: string; push_token: string; target: string | null; store_url: string | null; locale: string | null }>(`select * from ops_api.push_claim($1, $2)`, [send, limit])).rows);
const record = (send: string, results: unknown[]) => asService(db, (tx) => tx.query(`select ops_api.push_record($1, $2)`, [send, JSON.stringify(results)]));

beforeAll(async () => {
  db = await migratedDb();
  owner = await addUser(db, 'owner-push@example.com');
  member = await addUser(db, 'member-push@example.com');
  stranger = await addUser(db, 'stranger-push@example.com');
  freeOwner = await addUser(db, 'free-push@example.com');
  app = await createApp(db, owner, 'push-app');
  freeApp = await createApp(db, freeOwner, 'free-push-app');
  await db.query(`update ops.accounts set plan = 'pro' where id = $1`, [app.account_id]);
  await db.query(`insert into ops.members (project_id, user_id, role) values ($1, $2, 'member')`, [app.id, member]);
  key = (await db.query<{ public_key: string }>(`select public_key from ops.projects where id = $1`, [app.id])).rows[0]!.public_key;
  const manifest = {
    schemaVersion: 1,
    platforms: {
      ios: { minimum: '1.0.0', latest: '2.0.0', storeUrl: 'https://apps.apple.com/app/id1', exempt: ['0.0.1'], message: { en: { title: 'New version', body: 'Please update.' } } },
      android: { latest: '3.0.0' },
    },
  };
  await as(db, owner, (tx) => tx.query(`select ops.publish_manifest($1, $2, 1)`, [app.id, manifest]));
});
afterAll(() => db?.close());

describe('version_cmp mirrors spec §4', () => {
  it.each(conformance('versions.json').cases as { a: string; b: string; cmp: number }[])('$a vs $b', async (c) => {
    const { rows } = await db.query<{ c: number }>(`select ops.version_cmp($1, $2) c`, [c.a, c.b]);
    expect(rows[0]!.c).toBe(c.cmp);
  });
});

describe('push token type (spec §13.1)', () => {
  it.each(conformance('push.json').tokenType as { name: string; token: string | null; platform: string; pushTokenType?: string; expect: string | null }[])('$name', async (c) => {
    const { rows } = await db.query<{ t: string | null }>(`select ops.push_token_type($1, $2, $3) t`, [c.token, c.platform, c.pushTokenType ?? null]);
    expect(rows[0]!.t).toBe(c.expect);
  });

  it('check_in stores the token with its type; an oversized token is dropped', async () => {
    await checkIn('type-expo-1', { token: 'ExponentPushToken[abc]' });
    await checkIn('type-fcm-ios', { token: 'cJ3k:APA91b', tokenType: 'fcm' });
    await checkIn('type-big', { token: 'x'.repeat(5000), platform: 'android' });
    const { rows } = await db.query<{ install_id: string; push_token: string | null; push_token_type: string | null }>(
      `select install_id, push_token, push_token_type from ops.installs where install_id like 'type-%' order by install_id`,
    );
    expect(rows).toEqual([
      { install_id: 'type-big', push_token: null, push_token_type: null },
      { install_id: 'type-expo-1', push_token: 'ExponentPushToken[abc]', push_token_type: 'expo' },
      { install_id: 'type-fcm-ios', push_token: 'cJ3k:APA91b', push_token_type: 'fcm' },
    ]);
    await db.query(`delete from ops.installs where install_id like 'type-%'`);
  });
});

describe('the audience', () => {
  beforeAll(async () => {
    await checkIn('aud-rec-1', { outcome: 'recommended', target: '2.0.0', userId: 'u1' });
    await checkIn('aud-req-1', { outcome: 'required', version: '0.9.0', locale: 'en-GB' });
    await checkIn('aud-block', { outcome: 'block', version: '0.9.1' });
    await checkIn('aud-none', { outcome: 'none', version: '2.0.0' });
    await checkIn('aud-notoken', { outcome: 'recommended', token: null });
    await checkIn('aud-unknown', { outcome: 'recommended', token: 'not-hex' });
    await checkIn('aud-exempt', { outcome: 'recommended', version: '0.0.1' });
    await checkIn('aud-android', { outcome: 'recommended', platform: 'android', version: '2.0.0', token: 'fcm-token-1' });
    await checkIn('aud-old-1', { outcome: 'recommended' });
    await db.query(`update ops.installs set last_seen_at = now() - interval '91 days' where install_id = 'aud-old-1'`);
  });

  it('owners see how many outdated installs with a token a send would reach', async () => {
    expect(await count(OUTDATED, 'webhook')).toMatchObject({ matched: 3, capped: 0, ready: 3, apns: 3, identified: 1 });
    expect(await count({ platform: 'ios', outcomes: ['recommended'] }, 'webhook')).toMatchObject({ matched: 1 });
    expect(await count({ platform: 'ios', outcomes: ['required'] }, 'webhook')).toMatchObject({ matched: 2 });
    expect(await count({ platform: 'ios', below: '1.0.0' }, 'webhook')).toMatchObject({ matched: 2 });
    expect(await count({ platform: 'android', outcomes: ['recommended'] }, 'webhook')).toMatchObject({ matched: 1, fcm: 1 });
  });

  it('cloud delivery only counts token types with credentials', async () => {
    expect(await count(OUTDATED, 'cloud')).toMatchObject({ matched: 3, ready: 0 });
  });

  it('refuses audiences that are not about outdated installs', async () => {
    const reason = async (audience: unknown) => (await failure(() => count(audience)))?.message;
    expect(await reason({ platform: 'ios' })).toBe('audience.empty');
    expect(await reason({ platform: 'ios', outcomes: ['none'] })).toBe('audience.outcomes');
    expect(await reason({ platform: 'ios', below: '2.0.1' })).toBe('audience.below_above_latest');
    expect(await reason({ platform: 'macos', below: '1.0.0' })).toBe('audience.below_above_latest');
    expect(await reason({ platform: 'ios', below: 'drop table' })).toBe('audience.below');
    expect(await reason({ outcomes: ['recommended'] })).toBe('audience.platform');
  });

  it('owners and admins only', async () => {
    expect((await failure(() => rpc(member, `select ops.push_audience_count($1, $2) r`, [app.id, OUTDATED])))?.code).toBe('PT403');
    expect((await failure(() => rpc(stranger, `select ops.push_overview($1) r`, [app.id])))?.code).toBe('PT403');
    expect((await failure(() => as(db, null, (tx) => tx.query(`select ops.push_overview($1)`, [app.id]))))?.code).toBe('42501');
  });
});

describe('providers and the plan', () => {
  it('Free may set up its own webhook or OneSignal, not cloud delivery', async () => {
    const save = (provider: string) =>
      asService(db, (tx) => tx.query(`select ops_api.push_save_provider($1, $2, $3, 'v1.cipher', $4)`, [freeOwner, freeApp.id, provider, { host: 'hooks.example.com' }]));
    expect(await failure(() => save('webhook'))).toBeNull();
    expect(await failure(() => save('onesignal'))).toBeNull();
    for (const p of ['apns', 'fcm', 'expo']) expect((await failure(() => save(p)))?.code).toBe('PT402');
  });

  it('only an owner saves credentials', async () => {
    const r = await failure(() => asService(db, (tx) => tx.query(`select ops_api.push_save_provider($1, $2, 'webhook', 'x', '{}')`, [member, app.id])));
    expect(r?.code).toBe('PT403');
  });

  it('members never read a credential; owners see the summary only', async () => {
    await asService(db, (tx) => tx.query(`select ops_api.push_save_provider($1, $2, 'apns', 'v1.secret-cipher', $3)`, [owner, app.id, { keyId: 'ABC123DEFG', teamId: 'TEAM123456', bundleId: 'com.example.app' }]));
    expect((await failure(() => as(db, owner, (tx) => tx.query(`select * from ops.push_providers`))))?.code).toBe('42501');
    const overview = await rpc<{ cloudPush: boolean; providers: { provider: string; summary: Record<string, string> }[] }>(owner, `select ops.push_overview($1) r`, [app.id]);
    expect(overview.cloudPush).toBe(true);
    expect(overview.providers).toEqual([expect.objectContaining({ provider: 'apns', summary: { keyId: 'ABC123DEFG', teamId: 'TEAM123456', bundleId: 'com.example.app' } })]);
    expect(JSON.stringify(overview)).not.toContain('secret-cipher');
    const secrets = await asService(db, async (tx) => (await tx.query<{ provider: string; secret: string }>(`select provider, secret from ops_api.push_provider_secrets($1)`, [app.id])).rows);
    expect(secrets).toEqual([{ provider: 'apns', secret: 'v1.secret-cipher' }]);
  });

  it('automatic reminders are Pro; switching them off is not', async () => {
    const save = (user: string, project: string, days: number | null) => as(db, user, (tx) => tx.query(`select ops.push_save_settings($1, $2, null)`, [project, days]));
    expect((await failure(() => save(freeOwner, freeApp.id, 3)))?.code).toBe('PT402');
    expect(await failure(() => save(freeOwner, freeApp.id, null))).toBeNull();
    expect(await failure(() => save(owner, app.id, 3))).toBeNull();
    expect((await failure(() => save(member, app.id, null)))?.code).toBe('PT403');
  });

  it('a send needs the plan for cloud delivery and a provider', async () => {
    const free = (via: string) =>
      failure(() => svc(`select ops_api.push_create_send($1, $2, 'k-' || $3, 'manual', $3, $4, $5) r`, [freeOwner, freeApp.id, via, { platform: 'ios', outcomes: ['recommended'] }, MESSAGE]));
    expect((await free('cloud'))?.code).toBe('PT402');
    expect(await free('webhook')).toBeNull();
    expect((await failure(() => createSend('no-onesignal', 'onesignal')))?.code).toBe('PT409');
    expect((await failure(() => createSend('by-member', 'cloud', OUTDATED, MESSAGE, member)))?.code).toBe('PT403');
  });

  it('messages are short update texts', async () => {
    expect((await failure(() => createSend('bad-1', 'cloud', OUTDATED, {})))?.message).toBe('message.locales');
    expect((await failure(() => createSend('bad-2', 'cloud', OUTDATED, { en: { title: 'x'.repeat(81), body: 'b' } })))?.message).toBe('message.text');
    expect((await failure(() => createSend('bad-3', 'cloud', OUTDATED, { 'not a locale': { title: 't', body: 'b' } })))?.message).toBe('message.locale');
  });
});

describe('sending', () => {
  let first: string;

  it('a send is idempotent by key', async () => {
    const a = await createSend('manual-1');
    const b = await createSend('manual-1', 'cloud', { platform: 'ios', below: '1.0.0' });
    expect(a).toMatchObject({ created: true, matched: 3 });
    expect(b).toMatchObject({ created: false, id: a.id, matched: 3 });
    first = a.id;
  });

  it('claims each install once, with what the provider needs', async () => {
    const batch = await claim(first, 2);
    expect(batch.map((r) => r.install_id)).toEqual(['aud-block', 'aud-rec-1']);
    expect(batch[1]).toMatchObject({ provider: 'apns', push_token: HEX, target: '2.0.0', store_url: 'https://apps.apple.com/app/id1', locale: 'de-AT' });
    expect(batch[0]!.target).toBe('2.0.0'); // no target from the device: the platform's latest
    expect(batch[0]!.install_hash).toMatch(/^[0-9a-f]{64}$/);
    const rest = await claim(first);
    expect(rest.map((r) => r.install_id)).toEqual(['aud-req-1']);
    expect(await claim(first)).toEqual([]);
  });

  it('records results: dead tokens are cleared, failures give the week back', async () => {
    await record(first, [
      { installId: 'aud-block', status: 'sent' },
      { installId: 'aud-rec-1', status: 'invalid', error: '410' },
      { installId: 'aud-req-1', status: 'failed', error: '500' },
      { installId: 'not-claimed', status: 'sent' },
    ]);
    await asService(db, (tx) => tx.query(`select ops_api.push_finish($1, 'done')`, [first]));
    const s = (await db.query<Record<string, unknown>>(`select status, claimed, sent, failed, invalid from ops.push_sends where id = $1`, [first])).rows[0];
    expect(s).toEqual({ status: 'done', claimed: 3, sent: 1, failed: 1, invalid: 1 });
    const tokens = (await db.query<{ install_id: string; push_token: string | null }>(`select install_id, push_token from ops.installs where install_id in ('aud-rec-1', 'aud-block') order by 1`)).rows;
    expect(tokens).toEqual([
      { install_id: 'aud-block', push_token: HEX },
      { install_id: 'aud-rec-1', push_token: null },
    ]);
  });

  it('one reminder per install per 7 days, whoever sends it', async () => {
    expect(await count(OUTDATED)).toMatchObject({ matched: 2, capped: 1, ready: 1 });
    const second = await createSend('manual-2');
    expect(second).toMatchObject({ created: true, matched: 2 });
    expect((await claim(second.id)).map((r) => r.install_id)).toEqual(['aud-req-1']);
    const third = await createSend('manual-3');
    expect(await claim(third.id)).toEqual([]);
    expect((await db.query(`select capped from ops.push_sends where id = $1`, [third.id])).rows[0]).toEqual({ capped: 2 });
  });

  it('two sends racing for the same install: one gets it', async () => {
    await checkIn('race-0001', { outcome: 'recommended', token: HEX.replace('a1', 'b2') });
    const a = await createSend('race-a');
    const b = await createSend('race-b');
    const [x, y] = await Promise.all([claim(a.id), claim(b.id)]);
    expect([...x, ...y].filter((r) => r.install_id === 'race-0001')).toHaveLength(1);
  });

  it('a token replaced since the send is not cleared', async () => {
    await checkIn('swap-0001', { outcome: 'recommended', token: HEX.replace('a1', 'c3') });
    const s = await createSend('swap');
    expect((await claim(s.id)).map((r) => r.install_id)).toContain('swap-0001');
    await checkIn('swap-0001', { outcome: 'recommended', token: HEX.replace('a1', 'd4') });
    await record(s.id, [{ installId: 'swap-0001', status: 'invalid' }]);
    expect((await db.query(`select push_token from ops.installs where install_id = 'swap-0001'`)).rows[0]).toEqual({ push_token: HEX.replace('a1', 'd4') });
  });

  it('owners read the history; members do not; nobody reads deliveries or the ledger', async () => {
    const own = await as(db, owner, async (tx) => (await tx.query(`select id from ops.push_sends where project_id = $1`, [app.id])).rows);
    expect(own.length).toBeGreaterThan(2);
    expect(await as(db, member, async (tx) => (await tx.query(`select id from ops.push_sends where project_id = $1`, [app.id])).rows)).toEqual([]);
    for (const t of ['push_deliveries', 'push_cooldowns']) expect((await failure(() => as(db, owner, (tx) => tx.query(`select * from ops.${t}`))))?.code).toBe('42501');
    expect((await failure(() => as(db, owner, (tx) => tx.query(`select ops_api.push_claim($1)`, [first]))))?.code).toBe('42501');
  });
});

describe('automatic reminders', () => {
  it('new_version is due the set days after latest was published; below_minimum after minimum was', async () => {
    const candidates = () => asService(db, async (tx) => (await tx.query<{ project_id: string; platform: string; kind: string; version: string }>(`select project_id, platform, kind, version from ops_api.push_auto_candidates()`)).rows);
    expect(await candidates()).toEqual([]); // just published
    await db.query(`update ops.manifest_history set published_at = now() - interval '4 days' where project_id = $1`, [app.id]);
    expect(await candidates()).toEqual([
      { project_id: app.id, platform: 'android', kind: 'new_version', version: '3.0.0' },
      { project_id: app.id, platform: 'ios', kind: 'new_version', version: '2.0.0' },
    ]);
    await as(db, owner, (tx) => tx.query(`select ops.push_save_settings($1, 3, 0)`, [app.id]));
    expect((await candidates()).filter((c) => c.platform === 'ios').map((c) => c.kind)).toEqual(['below_minimum', 'new_version']);
  });

  it('a new latest starts the clock again; Free projects never qualify', async () => {
    const rev = (await db.query<{ revision: number; manifest: Record<string, unknown> }>(`select revision, manifest from ops.manifests where project_id = $1`, [app.id])).rows[0]!;
    const next = structuredClone(rev.manifest) as { platforms: { ios: { latest: string } } };
    next.platforms.ios.latest = '2.1.0';
    await as(db, owner, (tx) => tx.query(`select ops.publish_manifest($1, $2, $3)`, [app.id, next, rev.revision]));
    const kinds = await asService(db, async (tx) => (await tx.query<{ kind: string }>(`select kind from ops_api.push_auto_candidates() where project_id = $1 and platform = 'ios'`, [app.id])).rows.map((r) => r.kind));
    expect(kinds).toEqual(['below_minimum']);
    await db.query(`update ops.accounts set plan = 'free' where id = $1`, [app.account_id]);
    expect(await asService(db, async (tx) => (await tx.query(`select * from ops_api.push_auto_candidates()`)).rows)).toEqual([]);
    await db.query(`update ops.accounts set plan = 'pro' where id = $1`, [app.account_id]);
  });

  it('the schedule trigger is a no-op without vault and only for the database', async () => {
    await db.query(`select ops.trigger_job('push/auto')`);
    expect((await failure(() => as(db, owner, (tx) => tx.query(`select ops.trigger_job('push/auto')`))))?.code).toBe('42501');
  });
});
