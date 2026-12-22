import { cardClass, toneText, type Tone } from './styles';

/** White card on the page ground. With a title, the header sits inside the card's padding. */
export function Card({ title, actions, children, className = '', as: Tag = 'section' }: { title?: React.ReactNode; actions?: React.ReactNode; children: React.ReactNode; className?: string; as?: 'section' | 'div' | 'aside' }) {
  return (
    <Tag className={`${cardClass} min-w-0 [&>[data-card-head]+[data-card-body]]:pt-1 ${className}`}>
      {title || actions ? (
        <header data-card-head="" className="flex flex-wrap items-center justify-between gap-3 px-5 pt-5 pb-3 sm:px-6">
          <h2 className="text-heading font-bold text-ink">{title}</h2>
          {actions}
        </header>
      ) : null}
      {children}
    </Tag>
  );
}

/** Padded content of a card. Leave it out for content that runs to the edges (tables, lists). */
export function CardBody({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return <div data-card-body="" className={`px-5 py-5 sm:px-6 ${className}`}>{children}</div>;
}

/** A line under a card's content: footnotes, "* no latest in the manifest". */
export function CardFoot({ children }: { children: React.ReactNode }) {
  return <p className="border-t border-divider px-5 py-3 text-label text-muted sm:px-6">{children}</p>;
}

/** One number with its label: the tiles above a table. */
export function Stat({ label, value, sub, tone = 'neutral' }: { label: string; value: string; sub?: React.ReactNode; tone?: Tone }) {
  return (
    <div className={`${cardClass} flex min-w-0 flex-col gap-1.5 p-5`}>
      <div className="text-label font-semibold text-muted">{label}</div>
      <div className={`text-title font-extrabold tracking-title tabular-nums ${toneText[tone]}`}>{value}</div>
      {sub ? <div className="truncate text-label text-muted">{sub}</div> : null}
    </div>
  );
}
