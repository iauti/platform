import { getTranslations } from 'next-intl/server';
import { Button, Logo } from '@/components/ui';

/** Outside app/[locale]: the language of where the person is going (`next=/de/…`), else English. */
const localeOf = (next: string | undefined) => (/^\/de(\/|$)/.test(next ?? '') ? 'de' : 'en');

export async function generateMetadata({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const t = await getTranslations({ locale: localeOf((await searchParams).next), namespace: 'Login' });
  return { title: t('title'), robots: { index: false } };
}

/**
 * The sign-in mail's link lands here. Signing in waits for this button (a POST to
 * /auth/callback), so mail scanners that open links cannot use the one-time token up, and the
 * hashed token works in whatever browser or device opens the mail.
 */
export default async function ConfirmPage({ searchParams }: { searchParams: Promise<{ token_hash?: string; type?: string; next?: string }> }) {
  const { token_hash, type, next } = await searchParams;
  const locale = localeOf(next);
  const t = await getTranslations({ locale, namespace: 'Login' });
  return (
    <main lang={locale} className="flex min-h-screen items-start justify-center bg-surface px-6 py-16 sm:items-center">
      <div className="flex w-full max-w-[380px] flex-col gap-4">
        <Logo size="lg" />
        <h1 className="text-[28px] font-extrabold tracking-title text-ink">{t('title')}</h1>
        {token_hash && type ? (
          <form method="post" action="/auth/callback" className="flex flex-col gap-4">
            <p className="text-body text-muted">{t('confirm.body')}</p>
            <input type="hidden" name="token_hash" value={token_hash} />
            <input type="hidden" name="type" value={type} />
            <input type="hidden" name="next" value={next ?? '/dashboard'} />
            <Button type="submit" size="lg" className="w-full" autoFocus>
              {t('confirm.continue')}
            </Button>
          </form>
        ) : (
          <p className="text-body text-muted">
            {t.rich('confirm.incomplete', {
              link: (c) => <a href={locale === 'de' ? '/de/login' : '/login'} className="underline underline-offset-2 hover:text-ink">{c}</a>,
            })}
          </p>
        )}
      </div>
    </main>
  );
}
