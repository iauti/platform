import { toneClass, type Tone } from './styles';

/** A message in a status colour: errors, "Published", warnings. Errors are announced. */
export function Notice({ tone = 'info', children, className = '' }: { tone?: Tone; children: React.ReactNode; className?: string }) {
  return (
    <div role={tone === 'danger' ? 'alert' : undefined} className={`rounded-field px-4 py-3 text-control ${toneClass[tone]} ${tone === 'danger' ? 'border border-danger-line' : ''} ${className}`}>
      {children}
    </div>
  );
}

export function ErrorNote({ children }: { children: React.ReactNode }) {
  return <Notice tone="danger">{children}</Notice>;
}

/** Nothing to show yet, said plainly, with the next step when there is one. */
export function EmptyState({ title, children, action, className = '' }: { title?: React.ReactNode; children?: React.ReactNode; action?: React.ReactNode; className?: string }) {
  return (
    <div className={`flex flex-col items-center gap-2 px-6 py-10 text-center ${className}`}>
      {title ? <div className="text-heading font-bold text-ink">{title}</div> : null}
      {children ? <div className="max-w-md text-control text-muted">{children}</div> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}
