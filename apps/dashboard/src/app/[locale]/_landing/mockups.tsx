/**
 * Drawn stand-ins for the dashboard and a phone, for the landing examples. Plain markup (no
 * screenshots), so they follow the page's language and theme. Decorative: the text next to them
 * says the same, so assistive tech skips them.
 */

/** A dashboard card: title, an optional status, then label/value rows or any content. */
export function DashCard({ title, status, children }: { title: string; status?: string; children: React.ReactNode }) {
  return (
    <div className="w-full rounded-[16px] border border-line bg-surface shadow-[0_12px_32px_-16px_rgb(20_10_60/0.25)]">
      <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
        <span className="text-control font-bold text-ink">{title}</span>
        {status ? (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-success-bg px-2.5 py-0.5 text-meta font-bold text-success-fg">
            <span className="size-1.5 rounded-full bg-success-dot" />
            {status}
          </span>
        ) : null}
      </div>
      <div className="flex flex-col gap-3 px-4 py-4">{children}</div>
    </div>
  );
}

/** One setting in a card; `changed` marks the value the example is about. */
export function DashRow({ label, value, changed }: { label: string; value: React.ReactNode; changed?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3 text-label">
      <span className="text-muted">{label}</span>
      <span className={`text-right font-semibold ${changed ? 'rounded-[8px] bg-accent-soft px-2 py-0.5 text-accent-text' : 'text-ink'}`}>{value}</span>
    </div>
  );
}

export const DashButton = ({ children }: { children: React.ReactNode }) => (
  <span className="self-end rounded-full bg-accent px-3.5 py-1.5 text-label font-semibold text-on-accent">{children}</span>
);

/** Grey lines standing in for an app's content. */
const Lines = ({ count = 4 }: { count?: number }) => (
  <div className="flex flex-col gap-3 px-4 pt-3">
    {Array.from({ length: count }, (_, i) => (
      <div key={i} className="flex flex-col gap-1.5 rounded-[12px] bg-surface-2 p-3">
        <div className="h-2 w-2/3 rounded-full bg-line-strong/60" />
        <div className="h-2 w-5/6 rounded-full bg-line" />
      </div>
    ))}
  </div>
);

/**
 * A phone with an app inside. `app` replaces the content (a feedback thread); `top` and
 * `overlay` sit over it (a banner, a sheet); `lock` turns it into a lock screen for a push.
 */
export function Phone({ appName, top, overlay, app, lock }: { appName: string; top?: React.ReactNode; overlay?: React.ReactNode; app?: React.ReactNode; lock?: React.ReactNode }) {
  return (
    <div aria-hidden className="relative mx-auto h-[420px] w-[210px] shrink-0 overflow-hidden rounded-[34px] border-[6px] border-ink bg-ground shadow-[0_24px_48px_-20px_rgb(20_10_60/0.45)]">
      <div className="absolute top-1.5 left-1/2 z-20 h-[18px] w-[70px] -translate-x-1/2 rounded-full bg-ink" />
      {lock ? (
        <div className="flex h-full flex-col items-center bg-[linear-gradient(160deg,var(--color-gradient-from),var(--color-gradient-to))] px-3 pt-12">
          <span className="text-[44px] leading-none font-semibold text-on-accent">9:41</span>
          <div className="mt-8 w-full">{lock}</div>
        </div>
      ) : (
        <div className="flex h-full flex-col">
          <div className="flex items-center justify-between px-5 pt-2 text-[10px] font-bold text-ink">
            <span>9:41</span>
            <span>●●●</span>
          </div>
          <div className="px-4 pt-4 pb-1 text-[15px] font-extrabold text-ink">{appName}</div>
          {top}
          {app ?? <Lines />}
          {overlay ? (
            <div className="absolute inset-0 z-10 flex flex-col justify-end bg-ink/35">
              <div className="rounded-t-[20px] bg-surface px-4 pt-3 pb-5">{overlay}</div>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
