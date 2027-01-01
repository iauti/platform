import { segmented } from './styles';

export type SegmentedLook = keyof Omit<typeof segmented, 'option'>;
export interface SegmentedOption<T extends string> { value: T; label: React.ReactNode; title?: string }

/** One of a few choices, as a radio group. */
export function Segmented<T extends string>({ label, options, value, onChange, look = 'track' }: { label: string; options: SegmentedOption<T>[]; value: T; onChange: (v: T) => void; look?: SegmentedLook }) {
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

/** Classes for a segmented look on other elements (submit buttons, a tablist). */
export function segmentedOption(active: boolean, look: SegmentedLook = 'track') {
  return `${segmented.option} ${active ? segmented[look].on : segmented[look].off}`;
}
export const segmentedGroup = (look: SegmentedLook = 'track') => segmented[look].group;
