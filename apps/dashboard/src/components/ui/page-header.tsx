import { Link } from '@/i18n/navigation';
import { textLink } from '@iauti/platform-ui';

/** The page's h1, what the page is for, and its actions on the right (they wrap under on phones). */
export function PageHeader({ title, description, back, children }: { title: React.ReactNode; description?: React.ReactNode; back?: { href: string; label: string }; children?: React.ReactNode }) {
  return (
    <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
      <div className="flex min-w-0 flex-col gap-1.5">
        {back ? <BackLink href={back.href}>{back.label}</BackLink> : null}
        <h1 className="text-title font-extrabold tracking-title text-ink">{title}</h1>
        {description ? <p className="max-w-3xl text-control text-muted">{description}</p> : null}
      </div>
      {children ? <div className="flex flex-wrap items-center gap-2.5">{children}</div> : null}
    </div>
  );
}

export function BackLink({ href, children }: { href: string; children: React.ReactNode }) {
  return <Link href={href} className={`${textLink} self-start text-label no-underline`}>← {children}</Link>;
}
