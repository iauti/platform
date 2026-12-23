/** A fact the owner still has to fill in: visible on the page until it is (see lib/legal.ts). */
export function Todo({ children }: { children: React.ReactNode }) {
  return <mark className="rounded bg-warn-bg px-1 font-semibold text-warn-fg">TODO: {children}</mark>;
}

/** The value, or a visible TODO naming it. */
export function Fact({ value, missing }: { value: string | null; missing: string }) {
  return value ? <>{value}</> : <Todo>{missing}</Todo>;
}
