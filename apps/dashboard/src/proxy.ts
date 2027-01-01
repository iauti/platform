import { createServerClient } from '@supabase/ssr';
import createIntlMiddleware from 'next-intl/middleware';
import { NextResponse, type NextRequest } from 'next/server';
import { preferredLocale, LOCALE_COOKIE } from '@/i18n/dashboard';
import { publicPageOf, routing } from '@/i18n/routing';

const intl = createIntlMiddleware(routing);

/** Routes outside app/[locale]: auth callbacks and files. They skip next-intl. */
const isPlain = (path: string) => path === '/robots.txt' || path === '/sitemap.xml' || path.startsWith('/auth/');

/** `/de/p/x` → { locale: 'de', bare: '/p/x' }; no prefix → English (the default). */
function splitLocale(path: string): { locale: string | null; bare: string } {
  const m = /^\/(en|de)(?=\/|$)/.exec(path);
  return m ? { locale: m[1]!, bare: path.slice(m[0].length) || '/' } : { locale: null, bare: path };
}

/**
 * Refreshes the Supabase session cookie on every request. Every page (landing, legal and the
 * dashboard, in each language) goes through next-intl, which maps `/p/x` to `[locale]=en`.
 * Dashboard pages need a session and send signed-out visitors to /login in their language; one
 * opened without a prefix goes to the language the person prefers (dashboard.ts).
 */
export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const refreshed: { name: string; value: string; options: Parameters<NextResponse['cookies']['set']>[2] }[] = [];
  const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        for (const c of list) {
          request.cookies.set(c.name, c.value);
          refreshed.push(c);
        }
      },
    },
  });
  const { data } = await supabase.auth.getClaims();

  let response: NextResponse;
  const { locale, bare } = splitLocale(path);
  const prefix = (l: string | null) => (l && l !== routing.defaultLocale ? `/${l}` : '');
  const preferred = () => preferredLocale(request.cookies.get(LOCALE_COOKIE)?.value, request.headers.get('accept-language'));
  if (isPlain(path)) {
    response = NextResponse.next({ request });
  } else if (publicPageOf(path)) {
    response = intl(request);
  } else if (!data?.claims && bare !== '/login') {
    const url = request.nextUrl.clone();
    url.pathname = `${prefix(locale ?? preferred())}/login`;
    url.search = `?next=${encodeURIComponent(path + request.nextUrl.search)}`;
    response = NextResponse.redirect(url);
  } else if (!locale && preferred() !== routing.defaultLocale) {
    const url = request.nextUrl.clone();
    url.pathname = `${prefix(preferred())}${path}`;
    response = NextResponse.redirect(url);
  } else {
    response = intl(request);
  }
  for (const { name, value, options } of refreshed) response.cookies.set(name, value, options);
  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|webp|ico|mp4)$).*)'],
};
