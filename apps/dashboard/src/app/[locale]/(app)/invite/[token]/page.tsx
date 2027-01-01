import { getLocale, getTranslations } from 'next-intl/server';
import { Button, ButtonLink, Card, CardBody, ErrorNote, Logo, Notice, hintClass } from '@/components/ui';
import { DashboardLanguage } from '@/components/dashboard-language';
import { LegalLinks } from '@/components/legal-links';
import { getPathname } from '@/i18n/navigation';
import { dateTime } from '@/lib/format';
import { supabaseServer } from '@/lib/supabase/server';
import { maskEmail } from '@/lib/team';
import { acceptInvite } from './actions';

export async function generateMetadata() {
  const t = await getTranslations('Invite');
  return { title: t('title'), robots: { index: false } };
}

const ERROR_CODES = ['PT402', 'PT403', 'PT404', 'PT409', 'PT410', 'PT429', '22023'] as const;

/**
 * The link in the invite mail. Signed-out visitors were sent through /login?next=/invite/<token>
 * by the proxy, so here someone is always signed in; the token is never stored, only its hash.
 */
export default async function InvitePage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ error?: string }> }) {
  const { token } = await params;
  const { error } = await searchParams;
  const supabase = await supabaseServer();
  const [{ data: claims }, { data: rows }, t, locale] = await Promise.all([
    supabase.auth.getClaims(),
    supabase.rpc('invite_preview', { p_token: token }),
    getTranslations('Invite'),
    getLocale(),
  ]);
  const invite = rows?.[0] ?? null;
  const signedInAs = typeof claims?.claims?.email === 'string' ? claims.claims.email : null;
  // Back here, in this language, after signing in with another address.
  const next = getPathname({ href: `/invite/${encodeURIComponent(token)}`, locale });
  const problem = error ? t(`errors.${(ERROR_CODES as readonly string[]).includes(error) ? (error as (typeof ERROR_CODES)[number]) : 'unknown'}`) : null;
  const title = 'text-[22px] font-extrabold tracking-title text-ink';

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-6 bg-ground px-6 py-10">
      <Logo />
      <Card className="w-full max-w-[460px]">
        <CardBody className="space-y-4">
          {!invite ? (
            <>
              <h1 className={title}>{t('missingTitle')}</h1>
              <p className={hintClass}>{t('missingBody')}</p>
            </>
          ) : invite.state === 'accepted' ? (
            <>
              <h1 className={title}>{t('usedTitle')}</h1>
              <p className={hintClass}>{t('usedBody', { app: invite.project_name })}</p>
              <ButtonLink href={`/p/${invite.project_slug}`}>{t('open', { app: invite.project_name })}</ButtonLink>
            </>
          ) : invite.state !== 'pending' ? (
            <>
              <h1 className={title}>{invite.state === 'revoked' ? t('revokedTitle') : t('expiredTitle')}</h1>
              <p className={hintClass}>{t('askNew', { app: invite.project_name })}</p>
            </>
          ) : !invite.email_matches ? (
            <>
              <h1 className={title}>{t('join', { app: invite.project_name })}</h1>
              <Notice tone="warn">
                {t.rich('wrongAddress', { invited: maskEmail(invite.email), current: signedInAs ?? t('anotherAddress'), b: (c) => <b>{c}</b> })}
              </Notice>
              <form action="/auth/signout" method="post">
                <input type="hidden" name="next" value={next} />
                <Button type="submit">{t('signInOther')}</Button>
              </form>
            </>
          ) : (
            <>
              <h1 className={title}>{t('join', { app: invite.project_name })}</h1>
              <p className="text-body text-body-2">{t('body')}</p>
              {problem ? <ErrorNote>{problem}</ErrorNote> : null}
              <form action={acceptInvite}>
                <input type="hidden" name="token" value={token} />
                <Button type="submit">{t('accept', { app: invite.project_name })}</Button>
              </form>
              <p className={hintClass}>{t('validUntil', { date: dateTime(invite.expires_at, locale) })}</p>
            </>
          )}
        </CardBody>
      </Card>
      <div className="flex flex-wrap items-center justify-center gap-4">
        <LegalLinks />
        <DashboardLanguage />
      </div>
    </div>
  );
}
