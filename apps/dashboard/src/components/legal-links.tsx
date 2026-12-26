import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { LEGAL_PAGES } from '@/lib/legal';

/** Terms · Privacy · Imprint · DPA, for page footers, in the page's language. */
export async function LegalLinks({ className = '' }: { className?: string }) {
  const t = await getTranslations('Legal');
  return (
    <nav aria-label={t('nav')} className={`flex flex-wrap gap-x-4 gap-y-1 text-label text-muted ${className}`}>
      {LEGAL_PAGES.map((p) => (
        <Link key={p.href} href={p.href} className="hover:text-ink hover:underline underline-offset-2">
          {t(`links.${p.key}`)}
        </Link>
      ))}
      <span>© IAUTI Labs</span>
    </nav>
  );
}
