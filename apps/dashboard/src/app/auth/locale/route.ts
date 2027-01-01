import { NextResponse, type NextRequest } from 'next/server';
import { isLocale, saveMailLanguage } from '@/lib/mail-language';
import { supabaseServer } from '@/lib/supabase/server';

/**
 * POST { locale }: the dashboard's language switch saves the choice with the account, so mail
 * goes out in it too (lib/mail-language.ts). Signed out, or from another site, it does nothing.
 * Always 204: the switch does not wait for it (a keepalive request while the page reloads).
 */
export async function POST(request: NextRequest) {
  const done = new NextResponse(null, { status: 204 });
  const origin = request.headers.get('origin');
  if (origin && origin !== request.nextUrl.origin) return done;
  const body = (await request.json().catch(() => null)) as { locale?: unknown } | null;
  if (!isLocale(body?.locale)) return done;
  await saveMailLanguage(await supabaseServer(), body.locale);
  return done;
}
