import { describe, expect, it } from 'vitest';
import { callInvite } from '../src/lib/team';
import { isLocale, localeOfPath, saveMailLanguage, type AuthUserClient } from '../src/lib/mail-language';

function client(meta: Record<string, unknown> | null, { signedIn = true, fail = false } = {}) {
  const updates: Record<string, unknown>[] = [];
  const c: AuthUserClient = {
    auth: {
      getUser: async () => ({ data: { user: signedIn ? { user_metadata: meta } : null } }),
      updateUser: async ({ data }) => {
        if (fail) throw new Error('network');
        updates.push(data);
        return { error: null };
      },
    },
  };
  return { c, updates };
}

describe('mail language', () => {
  it('reads the language of a path', () => {
    expect([localeOfPath('/de/dashboard'), localeOfPath('/de'), localeOfPath('/dashboard'), localeOfPath('/design'), localeOfPath(null)]).toEqual(['de', 'de', 'en', 'en', 'en']);
    expect([isLocale('de'), isLocale('en'), isLocale('fr'), isLocale(1)]).toEqual([true, true, false, false]);
  });

  it('saves the language with the account only when it changes', async () => {
    const changed = client({ locale: 'en' });
    expect(await saveMailLanguage(changed.c, 'de')).toBe(true);
    expect(changed.updates).toEqual([{ locale: 'de' }]);
    const same = client({ locale: 'de' });
    expect(await saveMailLanguage(same.c, 'de')).toBe(false);
    expect(same.updates).toEqual([]);
    const fresh = client(null);
    expect(await saveMailLanguage(fresh.c, 'en')).toBe(true);
  });

  it('signed out or failing, it does nothing and never throws', async () => {
    const out = client(null, { signedIn: false });
    expect(await saveMailLanguage(out.c, 'de')).toBe(false);
    expect(out.updates).toEqual([]);
    expect(await saveMailLanguage(client({}, { fail: true }).c, 'de')).toBe(false);
  });

  it('an invite carries the inviter’s dashboard language to the team function', async () => {
    const calls: RequestInit[] = [];
    const fetch = (async (_: string, init: RequestInit) => (calls.push(init), new Response(JSON.stringify({ acceptUrl: 'https://platform.iautilabs.com/invite/t', mailed: true }), { status: 201 }))) as unknown as typeof globalThis.fetch;
    await callInvite({ projectId: 'p1', email: 'cat@example.com', locale: 'de' }, { supabaseUrl: 'https://x.supabase.co', anonKey: 'anon', accessToken: 'jwt', fetch });
    expect(JSON.parse(String(calls[0]!.body))).toEqual({ projectId: 'p1', email: 'cat@example.com', locale: 'de' });
  });
});
