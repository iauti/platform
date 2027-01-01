import { Link } from '@/i18n/navigation';
import { segmented } from './styles';

type Look = keyof Omit<typeof segmented, 'option'>;
interface Option<T extends string> { value: T; label: React.ReactNode; title?: string }

/** One of a few choices, as a radio group. */
export function Segmented<T extends string>({ label, options, value, onChange, look = 'track' }: { label: string; options: Option<T>[]; value: T; onChange: (v: T) => void; look?: Look }) {
  const s = segmented[look];
  return (
    <div role="radiogroup" aria-label={label} className={s.group}>
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={o.value === value} title={o.title} onClick={() => onChange(o.value)} className={`${segmented.option} ${o.value === value ? s.on : s.off}`}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** The same look for choices kept in the URL: each option is a link, the current one marked. */
export function SegmentedLinks({ label, options, value, href, look = 'plain' }: { label: string; options: Option<string>[]; value: string; href: (v: string) => string; look?: Look }) {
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

/** Classes for a segmented look on other elements (submit buttons, a tablist). */
export function segmentedOption(active: boolean, look: Look = 'track') {
  return `${segmented.option} ${active ? segmented[look].on : segmented[look].off}`;
}
export const segmentedGroup = (look: Look = 'track') => segmented[look].group;
