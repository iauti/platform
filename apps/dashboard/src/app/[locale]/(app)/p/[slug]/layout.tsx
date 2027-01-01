import { getLocale, getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { LegalLinks } from '@/components/legal-links';
import { Sidebar } from '@/components/sidebar';
import { Notice, textLink } from '@/components/ui';
import { accountFor } from '@/lib/account';
import { installWarning, shortDate, type InstallWarningMessage } from '@/lib/billing';
import { num } from '@/lib/format';
import { COMPANY } from '@/lib/legal';
import { projectBySlug } from '@/lib/projects';

export default async function ProjectLayout({ children, params }: { children: React.ReactNode; params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { projects, project, user, supabase, isAdmin } = await projectBySlug(slug);
  const [{ count }, { entitlements, usage, installState }, t, locale] = await Promise.all([
    supabase.from('reports').select('id', { count: 'exact', head: true }).eq('project_id', project.id).eq('status', 'new'),
    accountFor(supabase, project.account_id),
    getTranslations('Projects'),
    getLocale(),
  ]);
  // Over the limit: a warning on every page; past the grace, screenshots and cloud push pause.
  const warning = installWarning(entitlements, usage.activeInstalls, installState);
  const say = (m: InstallWarningMessage): string => {
    // Keys are picked at run time here, so their arguments are checked by the messages test instead.
    const w = (key: Parameters<typeof t>[0], values?: Record<string, string | number>) => t(key, values as never);
    const more = (k: 'quote' | 'upgrade') => (k === 'quote' ? w('installWarning.quote', { email: COMPANY.email }) : w('installWarning.upgrade'));
    switch (m.key) {
      case 'near':
      case 'overSoft':
        return w(`installWarning.${m.key}`, { plan: m.plan, used: num(m.used, locale), limit: num(m.limit, locale) });
      case 'overGrace': {
        const when = m.capsAt ? w('installWarning.onDate', { date: shortDate(m.capsAt, locale) }) : w('installWarning.inDays');
        return `${w('installWarning.overGrace', { plan: m.plan, used: num(m.used, locale), limit: num(m.limit, locale), when })} ${more(m.more)}`;
      }
      case 'over':
        return `${w('installWarning.over', { plan: m.plan })} ${more(m.more)}`;
      case 'capped':
        return `${w('installWarning.capped', { plan: m.plan, limit: num(m.limit, locale) })} ${m.upgradeTo ? w('installWarning.upgradeTo', { plan: m.upgradeTo }) : w('installWarning.contactFor', { limit: num(m.limit, locale) })}`;
    }
  };
  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <Sidebar slug={slug} projects={projects.map(({ slug, name }) => ({ slug, name }))} email={user.email ?? ''} newCount={count ?? 0} isAdmin={isAdmin} />
      <main className="min-w-0 flex-1 px-4 py-7 sm:px-6 md:px-10 md:py-9">
        <div className="mx-auto max-w-6xl">
          {warning ? (
            <Notice tone={warning.tone} className="mb-6">
              {say(warning.message)}{' '}
              {warning.contact ? (
                <a href={`mailto:${COMPANY.email}`} className={textLink}>{t('contactUs')}</a>
              ) : (
                <Link href={`/p/${slug}/billing`} className={textLink}>{t('seePlans')}</Link>
              )}
            </Notice>
          ) : null}
          {children}
          <LegalLinks className="mt-12 border-t border-line pt-5" />
        </div>
      </main>
    </div>
  );
}
