import { useId, type ComponentProps } from 'react';
import { errorClass, fieldClass, hintClass, labelClass, successClass, type FieldSize } from './styles';

interface FieldProps {
  label: React.ReactNode;
  hint?: React.ReactNode;
  /** Shown instead of the hint, in the danger colour. */
  error?: React.ReactNode;
  /** The hint in the success colour ("✓ Available"). */
  good?: boolean;
  className?: string;
  /** Visually hidden label, still read out. */
  hideLabel?: boolean;
}

/**
 * Label, control and hint or error. Pass a function to wire `id` and `aria-describedby` to the
 * control yourself (a <label for> then names it); pass an element and the label wraps it.
 */
export function Field({ label, hint, error, good, className = '', hideLabel, children }: FieldProps & { children: React.ReactNode | ((id: string, describedBy: string | undefined) => React.ReactNode) }) {
  const id = useId();
  const noteId = `${id}-note`;
  const note = error ?? hint;
  const noteEl = note ? <span id={noteId} className={error ? errorClass : good ? successClass : hintClass}>{note}</span> : null;
  const labelCls = hideLabel ? 'sr-only' : labelClass;
  if (typeof children === 'function') {
    return (
      <div className={`flex min-w-0 flex-col gap-1.5 ${className}`}>
        <label htmlFor={id} className={labelCls}>{label}</label>
        {children(id, note ? noteId : undefined)}
        {noteEl}
      </div>
    );
  }
  return (
    <label className={`flex min-w-0 flex-col gap-1.5 ${className}`}>
      <span className={labelCls}>{label}</span>
      {children}
      {noteEl}
    </label>
  );
}

interface ControlLook { size?: FieldSize; invalid?: boolean; mono?: boolean }
const look = ({ size, invalid, mono }: ControlLook, className = '') => ({
  className: fieldClass(size, `${mono ? 'font-mono' : ''} ${className}`),
  ...(invalid ? { 'aria-invalid': true as const } : {}),
});

export function Input({ size, invalid, mono, className, ...props }: ControlLook & Omit<ComponentProps<'input'>, 'size'>) {
  return <input {...look({ size, invalid, mono }, className)} {...props} />;
}

export function Select({ size, invalid, className = '', ...props }: Omit<ControlLook, 'mono'> & Omit<ComponentProps<'select'>, 'size'>) {
  return <select {...look({ size, invalid }, `cursor-pointer ${className}`)} {...props} />;
}

export function Textarea({ size, invalid, mono, className = '', ...props }: ControlLook & ComponentProps<'textarea'>) {
  return <textarea {...look({ size, invalid, mono }, `resize-y ${className}`)} {...props} />;
}
