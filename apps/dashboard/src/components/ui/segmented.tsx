import { segmented, type SegmentedLook, type SegmentedOption } from '@iauti/platform-ui';
import { Link } from '@/i18n/navigation';

/** The segmented look for choices kept in the URL: each option is a link, the current one marked. */
export function SegmentedLinks({ label, options, value, href, look = 'plain' }: { label: string; options: SegmentedOption<string>[]; value: string; href: (v: string) => string; look?: SegmentedLook }) {
  const s = segmented[look];
  return (
    <nav aria-label={label} className={s.group}>
      {options.map((o) => (
        <Link key={o.value} href={href(o.value)} scroll={false} aria-current={o.value === value ? 'true' : undefined} className={`${segmented.option} ${o.value === value ? s.on : s.off}`}>
          {o.label}
        </Link>
      ))}
    </nav>
  );
}
