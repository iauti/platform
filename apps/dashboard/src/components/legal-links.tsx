import Link from 'next/link';
import { LEGAL_LINKS } from '@/lib/legal';

/** Terms · Privacy · Imprint, for page footers. */
export function LegalLinks({ className = '' }: { className?: string }) {
  return (
    <nav aria-label="Legal" className={`flex flex-wrap gap-x-4 gap-y-1 text-label text-muted ${className}`}>
      {LEGAL_LINKS.map((l) => (
        <Link key={l.href} href={l.href} className="hover:text-ink hover:underline underline-offset-2">
          {l.label}
        </Link>
      ))}
      <span>© IAUTI Labs</span>
    </nav>
  );
}
