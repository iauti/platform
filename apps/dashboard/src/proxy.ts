import { createServerClient } from '@supabase/ssr';
import createIntlMiddleware from 'next-intl/middleware';
import { NextResponse, type NextRequest } from 'next/server';
import { publicPageOf, routing } from '@/i18n/routing';

const intl = createIntlMiddleware(routing);

/** Signed-out visitors may open these besides the public pages. */
const isOpen = (path: string) => path === '/login' || path === '/robots.txt' || path === '/sitemap.xml' || path.startsWith('/auth/');

/**
 * Refreshes the Supabase session cookie on every request. Public pages (landing and legal, in
 * every language) go through next-intl, which maps `/terms` to `[locale]=en`; every other page
 * needs a session and sends signed-out visitors to /login.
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
  if (publicPageOf(path)) {
    response = intl(request);
  } else if (!data?.claims && !isOpen(path)) {
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    url.search = `?next=${encodeURIComponent(path + request.nextUrl.search)}`;
    response = NextResponse.redirect(url);
  } else {
    response = NextResponse.next({ request });
  }
  for (const { name, value, options } of refreshed) response.cookies.set(name, value, options);
  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|webp|ico)$).*)'],
};
