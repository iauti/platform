import { useTranslations } from 'next-intl';
import { table } from './styles';

/** A table that scrolls sideways inside its box on narrow screens, never the page. */
export function Table({ head, children, empty, minWidth }: { head: React.ReactNode[]; children: React.ReactNode; empty?: string; minWidth?: number }) {
  const hasRows = Array.isArray(children) ? children.length > 0 : Boolean(children);
  return (
    <div className={table.wrap}>
      <table className={table.table} style={minWidth ? { minWidth } : undefined}>
        <thead>
          <tr className={table.headRow}>
            {head.map((h, i) => <th key={i} className={table.th}>{h}</th>)}
          </tr>
        </thead>
        <tbody className={table.body}>
          {hasRows ? children : (
            <tr><td colSpan={head.length} className="py-10! text-center text-muted">{empty ?? <NothingYet />}</td></tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

function NothingYet() {
  return <>{useTranslations('Common')('nothingYet')}</>;
}
