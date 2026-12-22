import { toneClass, toneDot, type Tone } from './styles';

/** A short label in a status colour: "latest", "bug", "admin". With `dot`, a status pill. */
export function Pill({ children, tone = 'neutral', dot, className = '' }: { children: React.ReactNode; tone?: Tone; dot?: boolean; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-meta font-bold ${toneClass[tone]} ${className}`}>
      {dot ? <span aria-hidden className={`size-1.5 rounded-full ${toneDot[tone]}`} /> : null}
      {children}
    </span>
  );
}

/** A chosen value that can be removed: a country in a picker, a condition. */
export function Chip({ children, onRemove, removeLabel }: { children: React.ReactNode; onRemove?: () => void; removeLabel?: string }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-accent-soft py-0.5 pr-1 pl-2.5 text-label font-semibold text-accent-text-hover">
      {children}
      {onRemove ? (
        <button type="button" aria-label={removeLabel} onClick={onRemove} className="inline-flex size-5 items-center justify-center rounded-full hover:bg-surface outline-none focus-visible:shadow-focus">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" aria-hidden><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
      ) : null}
    </span>
  );
}

/** A count next to a label (new feedback in the sidebar). */
export function Count({ children, active }: { children: React.ReactNode; active?: boolean }) {
  return <span className={`ml-2 rounded-full px-2 text-meta font-bold tabular-nums ${active ? 'bg-accent text-on-accent' : 'bg-track text-muted'}`}>{children}</span>;
}
