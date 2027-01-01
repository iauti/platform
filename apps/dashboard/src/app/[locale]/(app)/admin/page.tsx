import { getLocale, getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { notFound } from 'next/navigation';
import { Button, ButtonLink, Card, Logo, PageHeader, Pill, Stat, Table, textLink } from '@/components/ui';
import { ago, num, pct } from '@/lib/format';
import { session } from '@/lib/projects';

export async function generateMetadata() {
  const t = await getTranslations('Admin');
  return { title: t('metaTitle') };
}

/** Platform admins only: every project on this instance and everyone who signed in. */
export default async function Admin() {
  const { supabase, user, isAdmin } = await session();
  if (!isAdmin) notFound();
  const [t, locale] = await Promise.all([getTranslations('Admin'), getLocale()]);
  const n = (v: number) => num(v, locale);

  const [overviewRes, usersRes] = await Promise.all([supabase.rpc('admin_overview'), supabase.rpc('admin_users')]);
  const error = overviewRes.error ?? usersRes.error;
  if (error) throw new Error(error.message);
  const projects = overviewRes.data ?? [];
  const users = usersRes.data ?? [];

  const sum = (f: (p: (typeof projects)[number]) => number) => projects.reduce((s, p) => s + Number(f(p)), 0);
  const active30 = sum((p) => p.active_30d);
  const outdated = sum((p) => p.outdated_required) + sum((p) => p.outdated_recommended);

  return (
    <main className="min-w-0 px-4 py-7 sm:px-6 md:px-10 md:py-9">
      <div className="mx-auto max-w-6xl">
        <div className="mb-8"><Logo /></div>
        <PageHeader title={t('title')} description={t('description')}>
          <ButtonLink href="/new" variant="primary">{t('addApp')}</ButtonLink>
          <form action="/auth/signout" method="post"><Button type="submit" variant="secondary">{t('signOut')}</Button></form>
        </PageHeader>

        <div className="mb-6 grid grid-cols-[repeat(auto-fit,minmax(170px,1fr))] gap-4">
          <Stat label={t('stats.projects')} value={n(projects.length)} sub={t('stats.users', { count: users.length })} />
          <Stat label={t('stats.active7')} value={n(sum((p) => p.active_7d))} sub={t('stats.today', { count: n(sum((p) => p.active_1d)) })} />
          <Stat label={t('stats.active30')} value={n(active30)} sub={t('stats.ever', { count: n(sum((p) => p.installs)) })} />
          <Stat
            label={t('stats.toldToUpdate')}
            value={n(outdated)}
            sub={t('stats.ofActive', { share: pct(outdated, active30, locale) })}
            tone={sum((p) => p.outdated_required) > 0 ? 'danger' : outdated > 0 ? 'warn' : 'neutral'}
          />
          <Stat label={t('stats.newFeedback')} value={n(sum((p) => p.reports_new))} sub={t('stats.thisWeek', { count: n(sum((p) => p.reports_7d)) })} tone={sum((p) => p.reports_new) > 0 ? 'warn' : 'neutral'} />
        </div>

        <Card title={t('projects.title')} className="mb-6">
          <Table
            head={[t('projects.project'), t('projects.active'), t('projects.mustUpdate'), t('projects.shouldUpdate'), t('projects.reachable'), t('projects.lastCheckIn'), t('projects.feedback'), t('projects.rules'), t('projects.members')]}
            empty={t('projects.empty')}
          >
            {projects.map((p) => (
              <tr key={p.project_id}>
                <td>
                  <Link href={`/p/${p.slug}`} className={textLink}>{p.name}</Link>
                  <div className="font-mono text-meta text-muted">{p.slug}</div>
                </td>
                <td className="tabular-nums">{n(p.active_1d)} / {n(p.active_7d)} / {n(p.active_30d)}</td>
                <td className="tabular-nums">{p.outdated_required ? <Pill tone="danger">{n(p.outdated_required)}</Pill> : '–'}</td>
                <td className="tabular-nums">{p.outdated_recommended ? <Pill tone="warn">{n(p.outdated_recommended)}</Pill> : '–'}</td>
                <td className="tabular-nums" title={t('projects.reachableTitle')}>{n(p.identified)} / {n(p.with_push)}</td>
                <td className="whitespace-nowrap text-body-2">{ago(p.last_check_in, locale)}</td>
                <td className="tabular-nums">
                  <Link href={`/p/${p.slug}/feedback`} className="hover:text-accent-text">
                    {p.reports_new ? <Pill tone="accent">{n(p.reports_new)}</Pill> : '0'} / {n(p.reports)}
                  </Link>
                  {p.last_report ? <div className="text-meta text-muted">{ago(p.last_report, locale)}</div> : null}
                </td>
                <td className="whitespace-nowrap text-body-2">
                  r{p.manifest_revision ?? '–'}
                  <div className="text-meta text-muted">{ago(p.manifest_published, locale)}</div>
                </td>
                <td className="tabular-nums">{n(p.members)}</td>
              </tr>
            ))}
          </Table>
        </Card>

        <Card title={t('users.title')}>
          <Table head={[t('users.email'), t('users.role'), t('users.projects'), t('users.signedUp'), t('users.lastSignIn')]} empty={t('users.empty')}>
            {users.map((u) => (
              <tr key={u.user_id}>
                <td>{u.email}{u.email === user.email ? <span className="ml-1 text-meta text-muted">{t('users.you')}</span> : null}</td>
                <td>{u.is_admin ? <Pill tone="accent">{t('users.admin')}</Pill> : <Pill>{t('users.user')}</Pill>}</td>
                <td className="text-body-2">{u.projects.length ? u.projects.join(', ') : '–'}</td>
                <td className="whitespace-nowrap text-body-2">{ago(u.created_at, locale)}</td>
                <td className="whitespace-nowrap text-body-2">{ago(u.last_sign_in_at, locale)}</td>
              </tr>
            ))}
          </Table>
        </Card>
      </div>
    </main>
  );
}
