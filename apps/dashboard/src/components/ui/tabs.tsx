import { Link } from '@/i18n/navigation';

/** Underlined tabs across the top of a card, as links (feedback by status). */
export function TabLinks({ label, items }: { label: string; items: { href: string; label: React.ReactNode; count?: number; active: boolean }[] }) {
  return (
    <nav aria-label={label} className="flex gap-1 overflow-x-auto border-b border-line px-3 sm:px-4">
      {items.map((t) => (
        <Link
          key={t.href}
          href={t.href}
          aria-current={t.active ? 'page' : undefined}
          className={`-mb-px flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-3.5 text-control font-semibold capitalize outline-none focus-visible:shadow-focus ${t.active ? 'border-accent text-ink' : 'border-transparent text-muted hover:text-ink'}`}
        >
          {t.label}
          {t.count !== undefined ? <span className={`rounded-full px-2 text-meta font-bold tabular-nums ${t.active ? 'bg-accent-soft text-accent-text' : 'bg-track text-muted'}`}>{t.count}</span> : null}
        </Link>
      ))}
    </nav>
  );
}
