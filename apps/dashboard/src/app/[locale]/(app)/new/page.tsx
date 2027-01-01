import { getTranslations } from 'next-intl/server';
import { canCreateApp, PLANS } from '@iauti/platform-billing';
import { DashboardLanguage } from '@/components/dashboard-language';
import { Link } from '@/i18n/navigation';
import { Logo, textLink } from '@/components/ui';
import { myAccount } from '@/lib/account';
import { session } from '@/lib/projects';
import { apiHostFor } from '@/lib/snippets';
import { AddAppWizard } from './wizard';

export async function generateMetadata() {
  const t = await getTranslations('NewApp');
  return { title: t('title') };
}

export default async function NewProject() {
  const { projects, user, supabase, isAdmin } = await session();
  const [t, common] = await Promise.all([getTranslations('NewApp'), getTranslations('Common')]);
  // The same gate create_app enforces in the database; here it explains the limit up front.
  const { account, entitlements, usage } = await myAccount(supabase);
  const gate = isAdmin ? ({ allowed: true } as const) : canCreateApp(entitlements, usage.apps);
  const owned = projects.find((p) => account && p.account_id === account.id);
  return (
    <div className="flex min-h-screen flex-col items-center gap-8 px-4 pt-6 pb-16 sm:px-6 sm:pt-7">
      <header className="flex w-full max-w-[1120px] items-center justify-between gap-4">
        <Link href="/dashboard" className="rounded-control outline-none focus-visible:shadow-focus"><Logo /></Link>
        <div className="flex items-center gap-4">
          <DashboardLanguage />
          {projects.length ? (
            <Link href="/dashboard" className="text-control font-semibold text-muted hover:text-ink">{t('cancel')}</Link>
          ) : (
            <form action="/auth/signout" method="post"><button className="text-control font-semibold text-muted hover:text-ink">{common('signOut')}</button></form>
          )}
        </div>
      </header>
      <main className="w-full max-w-[760px]">
        {/* Always the wizard, so a refresh after "Create" (the plan limit is now reached) keeps it
            mounted on its Done step with the new key; it shows the limit on the other steps. */}
        <AddAppWizard
          apiHost={apiHostFor(process.env.NEXT_PUBLIC_SUPABASE_URL)}
          first={projects.length === 0}
          {...(gate.allowed ? {} : { blocked: { message: t('appLimit', { plan: entitlements.planName, count: gate.limit ?? 0, upgrade: PLANS[gate.upgradeTo].name }), ...(owned ? { plansHref: `/p/${owned.slug}/billing` } : {}) } })}
        />
        <p className="mt-8 text-center text-label text-muted">
          {t('signedInAs', { email: user.email ?? '' })}
          {projects.length ? <> · <Link href="/dashboard" className={textLink}>{t('backToApps')}</Link></> : null}
        </p>
      </main>
    </div>
  );
}
