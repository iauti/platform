'use client';
import { useTranslations } from 'next-intl';
import { Link, usePathname, useRouter } from '@/i18n/navigation';
import { DashboardLanguage } from './dashboard-language';
import { Count, Logo, textLink } from './ui';

interface Props {
  slug: string;
  projects: { slug: string; name: string }[];
  email: string;
  newCount: number;
  isAdmin?: boolean;
}

export function Sidebar({ slug, projects, email, newCount, isAdmin = false }: Props) {
  const path = usePathname();
  const router = useRouter();
  const t = useTranslations('Nav');
  const common = useTranslations('Common');
  const base = `/p/${slug}`;
  const items: { href: string; label: string; badge?: number }[] = [
    { href: base, label: t('versions') },
    { href: `${base}/feedback`, label: t('feedback'), badge: newCount },
    { href: `${base}/rules`, label: t('rules') },
    { href: `${base}/push`, label: t('push') },
    { href: `${base}/media`, label: t('media') },
    { href: `${base}/billing`, label: t('billing') },
    { href: `${base}/settings`, label: t('settings') },
  ];
  const active = (href: string) => (href === base ? path === base : path.startsWith(href));
  const current = projects.find((p) => p.slug === slug);

  return (
    <aside className="w-full shrink-0 border-b border-line bg-surface md:w-64 md:border-r md:border-b-0">
      <div className="flex flex-col gap-4 px-4 py-4 md:sticky md:top-0 md:h-screen md:gap-6 md:overflow-y-auto md:py-6">
      <div className="flex items-center justify-between gap-3 px-2">
        <Link href="/dashboard" className="rounded-control outline-none focus-visible:shadow-focus"><Logo /></Link>
        <div className="flex items-center gap-3 md:hidden">
          <DashboardLanguage />
          <form action="/auth/signout" method="post"><button className={`${textLink} text-label`}>{common('signOut')}</button></form>
        </div>
      </div>

      {/* A native select for the switching; the card around it is the look. */}
      <div className="relative flex items-center gap-2.5 rounded-field border border-line bg-ground px-3 py-2.5 focus-within:border-accent focus-within:shadow-focus">
        <span aria-hidden className="inline-flex size-7 shrink-0 items-center justify-center rounded-control bg-accent-soft text-label font-extrabold text-accent-text">
          {(current?.name ?? slug).slice(0, 1).toUpperCase()}
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-control font-bold text-ink">{current?.name ?? slug}</span>
          <span className="truncate font-mono text-meta text-muted">{slug}</span>
        </span>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden className="shrink-0 text-muted"><path d="M7 10l5-5 5 5M7 14l5 5 5-5" /></svg>
        <label className="sr-only" htmlFor="project-switcher">{t('app')}</label>
        <select
          id="project-switcher"
          value={slug}
          onChange={(e) => router.push(e.target.value === '__new' ? '/new' : `/p/${e.target.value}`)}
          className="absolute inset-0 cursor-pointer opacity-0"
        >
          {projects.map((p) => (
            <option key={p.slug} value={p.slug}>{p.name}</option>
          ))}
          <option value="__new">{t('addApp')}</option>
        </select>
      </div>

      <nav aria-label={t('appMenu')} className="-mx-1 overflow-x-auto px-1 md:mx-0 md:overflow-visible md:px-0">
        <ul className="flex gap-1 md:flex-col md:gap-0.5">
          {items.map((i) => (
            <li key={i.href} className="shrink-0">
              <Link
                href={i.href}
                aria-current={active(i.href) ? 'page' : undefined}
                className={`flex items-center justify-between rounded-full px-3.5 py-2.5 text-control font-semibold whitespace-nowrap outline-none focus-visible:shadow-focus ${active(i.href) ? 'bg-accent-soft text-accent-text' : 'text-body-2 hover:bg-ground hover:text-ink'}`}
              >
                {i.label}
                {i.badge ? <Count active>{i.badge}</Count> : null}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <div className="hidden flex-1 md:block" />
      <div className="hidden flex-col gap-3 md:flex">
        {isAdmin ? <Link href="/admin" className="rounded-full px-3.5 py-2 text-control font-semibold text-muted hover:bg-ground hover:text-ink">{t('allApps')}</Link> : null}
        <div className="border-t border-line px-2 pt-4 text-label text-muted">
          <div className="truncate" title={email}>{email}</div>
          <div className="mt-1 flex items-center justify-between gap-2">
            <form action="/auth/signout" method="post"><button className={textLink}>{common('signOut')}</button></form>
            <DashboardLanguage className="-mr-2" />
          </div>
        </div>
      </div>
      </div>
    </aside>
  );
}
