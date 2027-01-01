import { NextResponse, type NextRequest } from 'next/server';
import type { EmailOtpType } from '@supabase/supabase-js';
import { localeOfPath, saveMailLanguage } from '@/lib/mail-language';
import { supabaseServer } from '@/lib/supabase/server';

const safeNext = (next: string | null) => (next && next.startsWith('/') && !next.startsWith('//') ? next : '/dashboard');

const finish = async (origin: string, params: { get(name: string): unknown }, status?: number) => {
  const read = (name: string) => {
    const v = params.get(name);
    return typeof v === 'string' && v ? v : null;
  };
  const next = safeNext(read('next'));
  const code = read('code');
  const tokenHash = read('token_hash');
  const type = read('type') as EmailOtpType | null;
  const supabase = await supabaseServer();

  const { error } = code
    ? await supabase.auth.exchangeCodeForSession(code)
    : tokenHash && type
      ? await supabase.auth.verifyOtp({ token_hash: tokenHash, type })
      : { error: { message: read('error_description') ?? 'missing' } };

  if (error) {
    // The sign-in page in the language of where the person was going; it words the codes.
    const to = new URL(/^\/de(\/|$)/.test(next) ? '/de/login' : '/login', origin);
    if (next !== '/dashboard') to.searchParams.set('next', next);
    to.searchParams.set('error', /expired|invalid/i.test(error.message) ? 'expired' : error.message);
    return NextResponse.redirect(to, status);
  }
  // Mail follows the language they signed in in (/de/… → German).
  await saveMailLanguage(supabase, localeOfPath(next));
  return NextResponse.redirect(new URL(next, origin), status);
};

/**
 * Signs the browser in from a link. Supports the shapes Supabase can send: `?code=` (PKCE,
 * only in the browser that asked) and `?token_hash=&type=` (any browser; the e2e sign-in and
 * invites use it).
 */
export async function GET(request: NextRequest) {
  return finish(request.nextUrl.origin, request.nextUrl.searchParams);
}

/** The /auth/confirm button: the sign-in mail's hashed token, posted as a form. */
export async function POST(request: NextRequest) {
  // 303 so the browser follows with a GET.
  return finish(request.nextUrl.origin, await request.formData(), 303);
}
