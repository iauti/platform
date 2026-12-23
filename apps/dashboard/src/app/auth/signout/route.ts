import { NextResponse, type NextRequest } from 'next/server';
import { supabaseServer } from '@/lib/supabase/server';

/** A same-site path to come back to after signing in again (the invite page uses it). */
const safeNext = (next: unknown) => (typeof next === 'string' && next.startsWith('/') && !next.startsWith('//') ? next : null);

export async function POST(request: NextRequest) {
  const supabase = await supabaseServer();
  await supabase.auth.signOut();
  const form = await request.formData().catch(() => null);
  const next = safeNext(form?.get('next'));
  const url = new URL('/login', request.nextUrl.origin);
  if (next) url.searchParams.set('next', next);
  return NextResponse.redirect(url, { status: 303 });
}
