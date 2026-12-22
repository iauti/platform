import { NextResponse, type NextRequest } from 'next/server';
import type { EmailOtpType } from '@supabase/supabase-js';
import { supabaseServer } from '@/lib/supabase/server';

const safeNext = (next: string | null) => (next && next.startsWith('/') && !next.startsWith('//') ? next : '/');

/**
 * The magic link lands here. Supports both shapes Supabase can send:
 * `?code=` (PKCE, the default email template) and `?token_hash=&type=` (custom template).
 */
export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const next = safeNext(url.searchParams.get('next'));
  const code = url.searchParams.get('code');
  const tokenHash = url.searchParams.get('token_hash');
  const type = url.searchParams.get('type') as EmailOtpType | null;
  const supabase = await supabaseServer();

  const { error } = code
    ? await supabase.auth.exchangeCodeForSession(code)
    : tokenHash && type
      ? await supabase.auth.verifyOtp({ token_hash: tokenHash, type })
      : { error: { message: url.searchParams.get('error_description') ?? 'The link is missing its code.' } };

  if (error) {
    const to = new URL('/login', url.origin);
    to.searchParams.set('error', error.message);
    return NextResponse.redirect(to);
  }
  return NextResponse.redirect(new URL(next, url.origin));
}
