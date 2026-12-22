'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';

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
  const base = `/p/${slug}`;
  const sections: { title: string; items: { href: string; label: string; badge?: number }[] }[] = [
    { title: 'Observe', items: [{ href: base, label: 'Versions' }, { href: `${base}/feedback`, label: 'Feedback', badge: newCount }] },
    { title: 'Ship', items: [{ href: `${base}/rules`, label: 'Update rules' }] },
    { title: 'Project', items: [{ href: `${base}/settings`, label: 'Settings' }] },
    ...(isAdmin ? [{ title: 'Admin', items: [{ href: '/admin', label: 'All projects' }] }] : []),
  ];
  const active = (href: string) => (href === base ? path === base : path.startsWith(href));

  return (
    <aside className="flex w-full shrink-0 flex-col border-b border-line bg-white md:sticky md:top-0 md:h-screen md:w-56 md:border-r md:border-b-0">
      <div className="border-b border-line p-3">
        <label className="sr-only" htmlFor="project-switcher">Project</label>
        <select
          id="project-switcher"
          value={slug}
          onChange={(e) => router.push(e.target.value === '__new' ? '/new' : `/p/${e.target.value}`)}
          className="w-full cursor-pointer rounded-md border border-line bg-gray-50 px-2 py-1.5 text-sm font-medium outline-none focus:border-accent"
        >
          {projects.map((p) => (
            <option key={p.slug} value={p.slug}>{p.name}</option>
          ))}
          <option value="__new">+ New project</option>
        </select>
      </div>
      <nav className="flex gap-4 overflow-x-auto p-3 md:flex-1 md:flex-col md:gap-5">
        {sections.map((s) => (
          <div key={s.title} className="shrink-0">
            <div className="mb-1 hidden px-2 text-[11px] font-semibold tracking-wide text-gray-400 uppercase md:block">{s.title}</div>
            <ul className="flex gap-1 md:flex-col">
              {s.items.map((i) => (
                <li key={i.href}>
                  <Link
                    href={i.href}
                    className={`flex items-center justify-between rounded-md px-2 py-1.5 whitespace-nowrap ${active(i.href) ? 'bg-accent-soft font-medium text-accent' : 'text-gray-700 hover:bg-gray-100'}`}
                  >
                    {i.label}
                    {i.badge ? <span className="ml-2 rounded-full bg-accent px-1.5 text-[11px] font-semibold text-white">{i.badge}</span> : null}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
      <div className="hidden border-t border-line p-3 text-xs text-gray-500 md:block">
        <div className="truncate" title={email}>{email}</div>
        <form action="/auth/signout" method="post"><button className="mt-1 text-accent hover:underline">Sign out</button></form>
      </div>
    </aside>
  );
}
