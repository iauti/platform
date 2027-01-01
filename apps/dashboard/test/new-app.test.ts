import { beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyInput, normalize, seedManifest, validate, type NewAppInput } from '../src/lib/new-app';
import { apiHostFor, DEFAULT_API_HOST, setupSnippets } from '../src/lib/snippets';
import sdk from '../../../sdks/js-core/package.json';

const suitcase = (): NewAppInput => ({
  ...emptyInput(),
  name: ' Suitcase ',
  slug: 'Suitcase',
  ios: { enabled: true, bundleId: 'com.iauti.suitcase', storeId: 'id6836793095', storeUrl: '', version: '0.2.0', minOs: '16.0' },
  android: { enabled: true, packageName: 'com.iauti.suitcase', storeUrl: '', version: '' },
});

describe('validate', () => {
  it('accepts a normalized store-filled app', () => {
    expect(validate(normalize(suitcase()))).toEqual({});
  });
  it('flags bad fields only on enabled platforms', () => {
    const v = normalize({ ...suitcase(), name: '', slug: '-x', ios: { ...suitcase().ios, bundleId: 'nodots', storeId: '12', version: 'one' }, android: { enabled: false, packageName: 'bad', storeUrl: 'ftp://x', version: 'x' } });
    expect(Object.keys(validate(v)).sort()).toEqual(['ios.bundleId', 'ios.storeId', 'ios.version', 'name', 'slug']);
  });
  it('normalize survives junk from the client', () => {
    const junk = { name: 5, slug: null, ios: { enabled: 'yes' }, android: {}, seed: { feedbackEmail: 'always' } } as unknown as NewAppInput;
    const n = normalize(junk);
    expect(n.name).toBe('5');
    expect(n.ios.enabled).toBe(false);
    expect(n.seed.feedbackEmail).toBe('optional');
  });
});

describe('seedManifest', () => {
  it('store links, minimum OS and current versions; no minimum, no rules', () => {
    const m = seedManifest(normalize(suitcase()));
    expect(m).toEqual({
      platforms: {
        ios: { storeUrl: 'https://apps.apple.com/app/id6836793095', minOs: '16.0', latest: '0.2.0' },
        android: { storeUrl: 'https://play.google.com/store/apps/details?id=com.iauti.suitcase' },
      },
      feedback: { enabled: true, email: 'optional', screenshot: true, shake: false },
    });
    expect(JSON.stringify(m)).not.toMatch(/minimum"|rules/);
  });
  it('leaves platforms empty when seeding is off, and drops disabled ones', () => {
    const input = normalize({ ...suitcase(), android: { ...suitcase().android, enabled: false }, seed: { ...emptyInput().seed, stores: false, latest: false, feedback: false } });
    expect(seedManifest(input)).toEqual({ platforms: { ios: {} }, feedback: { enabled: false } });
  });
  it('a typed store URL wins over the id', () => {
    const input = normalize({ ...suitcase(), ios: { ...suitcase().ios, storeUrl: 'https://testflight.apple.com/join/abc' } });
    expect((seedManifest(input).platforms as Record<string, Record<string, string>>).ios!.storeUrl).toBe('https://testflight.apple.com/join/abc');
  });
});

describe('setup snippets', () => {
  const key = 'ipk_' + 'a'.repeat(36);
  it('use the slug and key in every SDK', () => {
    const s = setupSnippets({ slug: 'rise-and-shame', publicKey: key, apiHost: DEFAULT_API_HOST, iosBundleId: 'com.x.alarm' });
    expect(s.map((x) => x.id)).toEqual(['react-native', 'swift', 'kotlin']);
    for (const x of s) expect(x.code).toContain(key);
    expect(s[0]!.code).toContain("createPlatform({ app: 'rise-and-shame' })");
    expect(s[0]!.code).toContain(`platformCloud({ key: '${key}' })`);
    expect(s[1]!.code).toContain('struct RiseAndShameApp: App');
    expect(s[1]!.code).toContain(`PlatformCloud(key: "${key}")`);
    expect(s[1]!.code).toContain('import IautiPlatformCloud');
    expect(s[1]!.code).toContain('@Environment(\\.scenePhase)');
    expect(s[1]!.code).toContain('ITunesLookup(bundleId: "com.x.alarm")');
    expect(s[1]!.code).not.toContain('?key=');
    expect(s[1]!.install).toContain('IautiPlatformCloud');
    expect(s[2]!.code).toContain(`PlatformCloud(key = "${key}", storage = storage)`);
    expect(s[2]!.install).toContain(`com.iautilabs.platform:cloud:${sdk.version}`);
  });
  it('self-hosted: pass the host along', () => {
    const host = apiHostFor('https://abc.supabase.co/');
    expect(host).toBe('https://abc.supabase.co/functions/v1/platform-api');
    const [rn, swift, kotlin] = setupSnippets({ slug: 'a1', publicKey: key, apiHost: host });
    expect(rn!.code).toContain(`host: '${host}'`);
    expect(swift!.code).toContain(`host: URL(string: "${host}")!`);
    expect(kotlin!.code).toContain(`host = "${host}"`);
    expect(apiHostFor(undefined)).toBe(DEFAULT_API_HOST);
  });
  it('the cloud project maps to the SDK default on its own domain, so no host is passed', () => {
    expect(DEFAULT_API_HOST).toBe('https://api.iautilabs.com/functions/v1/platform-api');
    const host = apiHostFor('https://vrikczqbetcgztgczzlt.supabase.co/');
    expect(host).toBe(DEFAULT_API_HOST);
    const [rn, swift, kotlin] = setupSnippets({ slug: 'a1', publicKey: key, apiHost: host });
    for (const s of [rn!, swift!, kotlin!]) expect(s.code).not.toMatch(/host|supabase\.co/);
  });
  it('installs react-native-mmkv with the React Native SDK', () => {
    const [rn] = setupSnippets({ slug: 'a1', publicKey: key, apiHost: DEFAULT_API_HOST });
    expect(rn!.install.split(' ')).toContain('react-native-mmkv');
    expect(rn!.install).not.toContain('#');
    expect(rn!.code).toContain('Expo Go');
  });
});

// ── the server action, with Supabase faked ────────────────────────────────────────────

const rpc = vi.fn();
const getUser = vi.fn();
vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
// The action words its errors with getTranslations; outside a request, the English messages.
vi.mock('next-intl/server', async () => {
  const { createTranslator } = await import('next-intl');
  const { default: messages } = await import('../messages/en');
  return { getTranslations: async (namespace: string) => createTranslator({ locale: 'en', messages, namespace: namespace as 'NewApp' }) };
});
vi.mock('../src/lib/supabase/server', () => ({ supabaseServer: async () => ({ rpc, auth: { getUser } }) }));
const actions = await import('../src/app/[locale]/(app)/new/actions');

describe('createApp action', () => {
  beforeEach(() => {
    rpc.mockReset();
    getUser.mockReset().mockResolvedValue({ data: { user: { id: 'u1' } } });
  });

  const db = (over: Record<string, { data: unknown; error: unknown }> = {}) =>
    rpc.mockImplementation(async (fn: string) =>
      over[fn] ?? {
        my_account: { data: { id: 'a1', owner_id: 'u1', plan: 'free' }, error: null },
        account_usage: { data: [{ apps: 0, active_installs: 0, extra_members: 0 }], error: null },
        is_admin: { data: false, error: null },
        create_app: { data: { id: 'p1', slug: 'suitcase', name: 'Suitcase', public_key: 'ipk_x', created_at: '' }, error: null },
      }[fn] ?? { data: null, error: { message: `unexpected ${fn}` } },
    );
  const created = () => rpc.mock.calls.filter(([fn]) => fn === 'create_app');

  it('creates the project with the seeded manifest in one call', async () => {
    db();
    const r = await actions.createApp(suitcase());
    expect(r).toEqual({ ok: true, slug: 'suitcase', name: 'Suitcase', publicKey: 'ipk_x' });
    expect(created()).toHaveLength(1);
    const [fn, args] = created()[0]!;
    expect(fn).toBe('create_app');
    expect(args.p_slug).toBe('suitcase');
    expect(args.p_name).toBe('Suitcase');
    expect(args.p_manifest.platforms.ios.latest).toBe('0.2.0');
  });
  it('maps a unique violation to "taken" on the slug field', async () => {
    db({ create_app: { data: null, error: { code: '23505', message: 'duplicate key value violates unique constraint "projects_slug_key"' } } });
    const r = await actions.createApp(suitcase());
    expect(r).toEqual({ ok: false, error: 'The slug “suitcase” is taken.', errors: { slug: 'taken' } });
  });
  it('a Free account that owns an app gets the plan message and no create_app call', async () => {
    db({ account_usage: { data: [{ apps: 1, active_installs: 0, extra_members: 0 }], error: null } });
    const r = await actions.createApp(suitcase());
    expect(r).toMatchObject({ ok: false, error: expect.stringMatching(/Free plan includes 1 app/) });
    expect(created()).toHaveLength(0);
  });
  it('Pro and platform admins are not limited', async () => {
    db({ my_account: { data: { id: 'a1', owner_id: 'u1', plan: 'pro' }, error: null }, account_usage: { data: [{ apps: 9 }], error: null } });
    expect(await actions.createApp(suitcase())).toMatchObject({ ok: true });
    rpc.mockReset();
    db({ is_admin: { data: true, error: null }, account_usage: { data: [{ apps: 9 }], error: null } });
    expect(await actions.createApp(suitcase())).toMatchObject({ ok: true });
  });
  it('the database’s own limit (PT402) reads as the plan message', async () => {
    db({ create_app: { data: null, error: { code: 'PT402', message: 'app_limit: the Free plan includes 1 app(s)' } } });
    expect(await actions.createApp(suitcase())).toEqual({ ok: false, error: 'The Free plan includes 1 app. Upgrade to Indie to add more.' });
  });
  it('does not call the database with invalid input or when signed out', async () => {
    expect(await actions.createApp({ ...suitcase(), slug: '' })).toMatchObject({ ok: false, errors: { slug: expect.any(String) } });
    getUser.mockResolvedValue({ data: { user: null } });
    expect(await actions.createApp(suitcase())).toEqual({ ok: false, error: 'Sign in again.' });
    expect(await actions.findApps('Spotify', 'us')).toEqual({ ok: false, error: 'signIn' });
    expect(rpc).not.toHaveBeenCalled();
  });
  it('checkSlug: true, false, or unknown when the check fails', async () => {
    rpc.mockResolvedValueOnce({ data: true, error: null }).mockResolvedValueOnce({ data: false, error: null }).mockResolvedValueOnce({ data: null, error: { message: 'boom' } });
    expect(await actions.checkSlug('a1')).toEqual({ slug: 'a1', available: true });
    expect(await actions.checkSlug('a1')).toEqual({ slug: 'a1', available: false });
    expect(await actions.checkSlug('a1')).toEqual({ slug: 'a1', available: null });
    expect(rpc).toHaveBeenCalledWith('slug_available', { p_slug: 'a1' });
  });
});
