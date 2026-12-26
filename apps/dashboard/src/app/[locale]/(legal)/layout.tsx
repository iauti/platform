import { LanguageSwitcher } from '@/components/language-switch-server';
import { LegalLinks } from '@/components/legal-links';
import { Logo } from '@/components/ui';
import { Link } from '@/i18n/navigation';

/** Public pages (no session needed, see proxy.ts): plain text on one column, in the page's language. */
export default function LegalLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-ground px-6 py-10 sm:px-10">
      <div className="mx-auto flex max-w-[720px] flex-col gap-8">
        <div className="flex items-center justify-between gap-4">
          <Link href="/" aria-label="IAUTI Platform">
            <Logo />
          </Link>
          <LanguageSwitcher />
        </div>
        <article className="legal flex flex-col gap-4 text-body text-body-2 [&_h1]:text-[30px] [&_h1]:font-extrabold [&_h1]:tracking-title [&_h1]:text-ink [&_h2]:mt-4 [&_h2]:text-[19px] [&_h2]:font-bold [&_h2]:text-ink [&_a]:font-semibold [&_a]:text-accent-text [&_a:hover]:underline [&_ul]:list-disc [&_ul]:space-y-1 [&_ul]:pl-5">
          {children}
        </article>
        <LegalLinks className="border-t border-line pt-6" />
      </div>
    </div>
  );
}
