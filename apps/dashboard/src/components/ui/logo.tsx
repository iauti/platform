/** Gradient mark, "IAUTI" and a muted "Platform". */
export function Logo({ size = 'md' }: { size?: 'md' | 'lg' }) {
  const lg = size === 'lg';
  return (
    <span className={`inline-flex items-center ${lg ? 'gap-3' : 'gap-2.5'}`}>
      <span aria-hidden className={`bg-brand-mark ${lg ? 'size-[34px] rounded-[10px]' : 'size-7 rounded-control'}`} />
      <span className={`font-extrabold tracking-tight text-ink ${lg ? 'text-[19px]' : 'text-base'}`}>
        IAUTI <span className="font-medium text-muted">Platform</span>
      </span>
    </span>
  );
}
