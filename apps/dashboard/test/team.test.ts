import { describe, expect, it } from 'vitest';
import { callInvite, inviteDbError, inviteErrorOf } from '../src/lib/team';

const ctx = (respond: (url: string, init: RequestInit) => Response, calls: [string, RequestInit][] = []) => ({
  supabaseUrl: 'https://x.supabase.co/',
  anonKey: 'anon',
  accessToken: 'jwt',
  fetch: (async (url: string, init: RequestInit) => (calls.push([url, init]), respond(url, init))) as unknown as typeof fetch,
});

describe('team invites (dashboard)', () => {
  it('posts the normalised address to the team function as the user', async () => {
    const calls: [string, RequestInit][] = [];
    const out = await callInvite(
      { projectId: 'p1', email: ' Cat@Example.com ' },
      ctx(() => new Response(JSON.stringify({ acceptUrl: 'https://platform.iautilabs.com/invite/t', mailed: true }), { status: 201 }), calls),
    );
    expect(out).toEqual({ ok: true, email: 'cat@example.com', acceptUrl: 'https://platform.iautilabs.com/invite/t', mailed: true });
    expect(calls[0]![0]).toBe('https://x.supabase.co/functions/v1/team/invite');
    expect(JSON.parse(String(calls[0]![1].body))).toEqual({ projectId: 'p1', email: 'cat@example.com' });
    expect((calls[0]![1].headers as Record<string, string>).authorization).toBe('Bearer jwt');
  });

  it('a bad address never leaves the dashboard', async () => {
    const calls: [string, RequestInit][] = [];
    expect(await callInvite({ projectId: 'p1', email: 'cat' }, ctx(() => new Response('{}'), calls))).toEqual({ ok: false, error: 'invalidEmail' });
    expect(calls).toEqual([]);
  });

  it('refusals become codes the settings page words', async () => {
    const answer = (status: number, error: string) => ctx(() => new Response(JSON.stringify({ error }), { status }));
    expect(await callInvite({ projectId: 'p', email: 'a@b.io' }, answer(402, 'PT402'))).toEqual({ ok: false, error: 'upgrade' });
    expect(await callInvite({ projectId: 'p', email: 'a@b.io' }, answer(409, 'PT409'))).toEqual({ ok: false, error: 'alreadyMember' });
    expect(await callInvite({ projectId: 'p', email: 'a@b.io' }, answer(401, 'sign in first'))).toEqual({ ok: false, error: 'signIn' });
    expect(await callInvite({ projectId: 'p', email: 'a@b.io' }, answer(500, 'internal error'))).toEqual({ ok: false, error: 'unavailable' });
    const offline = { ...ctx(() => new Response()), fetch: (async () => { throw new Error('offline'); }) as unknown as typeof fetch };
    expect(await callInvite({ projectId: 'p', email: 'a@b.io' }, offline)).toEqual({ ok: false, error: 'unreachable' });
  });

  it('database errors by code', () => {
    expect(inviteDbError({ code: 'PT410' })).toMatch(/expired/);
    expect(inviteDbError(null)).toBeNull();
    expect(inviteErrorOf('PT410')).toBe('expired');
    expect(inviteErrorOf('42501')).toBeNull();
    expect(inviteErrorOf('toString')).toBeNull();
  });
});
