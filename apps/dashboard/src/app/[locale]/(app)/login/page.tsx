import { getLocale, getTranslations } from 'next-intl/server';
import { DashboardLanguage } from '@/components/dashboard-language';
import { LegalLinks } from '@/components/legal-links';
import { Logo } from '@/components/ui';
import { getPathname, Link } from '@/i18n/navigation';
import { LoginForm } from './login-form';

export async function generateMetadata() {
  const t = await getTranslations('Login');
  return { title: t('title') };
}

/** Error codes /auth/callback sends; anything else is Supabase's own message, shown as is. */
const ERROR_KEYS = { expired: 'linkExpired', missing: 'linkMissing' } as const;

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const { next, error } = await searchParams;
  const [t, locale] = await Promise.all([getTranslations('Login'), getLocale()]);
  const problem = error ? (error in ERROR_KEYS ? t(ERROR_KEYS[error as keyof typeof ERROR_KEYS]) : error) : null;
  const invite = /^(\/(en|de))?\/invite\//.test(next ?? '');
  const link = 'underline underline-offset-2 hover:text-ink';
  return (
    <div className="flex min-h-screen flex-col bg-surface lg:flex-row">
      <section className="bg-brand-wash flex min-w-0 flex-col justify-between gap-8 bg-ground px-6 py-8 sm:px-10 sm:py-12 lg:flex-[1.2] lg:gap-10 lg:p-14">
        <div className="flex items-center justify-between gap-4">
          <Logo size="lg" />
          <DashboardLanguage />
        </div>
        <div className="flex max-w-[520px] flex-col gap-4">
          <h1 className="text-[34px] leading-[1.1] font-extrabold tracking-display text-ink sm:text-[44px] lg:text-display">
            {t.rich('headline', { accent: (c) => <span className="bg-brand-text text-clip">{c}</span> })}
          </h1>
          <p className="text-[17px] leading-relaxed text-body-2">{t('subline')}</p>
        </div>
        <span className="hidden text-label text-muted lg:block">{t('byline')}</span>
      </section>
      <main className="flex min-w-0 flex-1 items-start justify-center px-6 py-10 sm:px-10 lg:items-center lg:p-14">
        <div className="flex w-full max-w-[380px] flex-col gap-4">
          <h2 className="text-[28px] font-extrabold tracking-title text-ink">{t('title')}</h2>
          <p className="text-body text-muted">{invite ? t('introInvite') : t('intro')}</p>
          <LoginForm next={next ?? getPathname({ href: '/dashboard', locale })} error={problem} />
          <p className="text-label text-muted">
            {t.rich('terms', {
              terms: (c) => <Link href="/terms" className={link}>{c}</Link>,
              privacy: (c) => <Link href="/privacy" className={link}>{c}</Link>,
            })}
          </p>
          <LegalLinks className="mt-4" />
        </div>
      </main>
    </div>
  );
}
