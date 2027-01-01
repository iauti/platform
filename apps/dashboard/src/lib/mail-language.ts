/**
 * The language mails go out in: the one the person uses the dashboard in, kept with their account
 * (Supabase Auth user metadata `locale`). The edge functions read it when they mail (ops_api
 * lookups), and so do the Supabase sign-in mails (`{{ .Data.locale }}`). Saved when they switch
 * the dashboard's language and when they sign in; a new account gets it at sign-up. English
 * when never saved.
 */
import { routing, type Locale } from '@/i18n/routing';

export const isLocale = (v: unknown): v is Locale => typeof v === 'string' && (routing.locales as readonly string[]).includes(v);

/** `/de/p/x` → 'de'; anything else → 'en' (the default has no prefix). */
export const localeOfPath = (path: string | null | undefined): Locale => (/^\/de(\/|$)/.test(path ?? '') ? 'de' : 'en');

/** The part of a Supabase Auth client this needs (browser or server). */
export interface AuthUserClient {
  auth: {
    getUser(): PromiseLike<{ data: { user: { user_metadata?: Record<string, unknown> | null } | null } }>;
    updateUser(attrs: { data: Record<string, unknown> }): PromiseLike<{ error: unknown }>;
  };
}

/**
 * Stores `locale` as the signed-in user's mail language, unless it already is. Never throws:
 * a failed save leaves mail in the previous language. Returns whether it wrote.
 */
export async function saveMailLanguage(client: AuthUserClient, locale: Locale, known?: { user_metadata?: Record<string, unknown> | null } | null): Promise<boolean> {
  try {
    const user = known ?? (await client.auth.getUser()).data.user;
    if (!user || user.user_metadata?.locale === locale) return false;
    const { error } = await client.auth.updateUser({ data: { locale } });
    return !error;
  } catch {
    return false;
  }
}
