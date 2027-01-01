import { Link } from '@/i18n/navigation';
import type { ComponentProps } from 'react';
import { buttonClass, type ButtonSize, type ButtonVariant } from './styles';

interface Look { variant?: ButtonVariant; size?: ButtonSize }

/** `type` defaults to "button": a submit button says so. */
export function Button({ variant, size, className = '', type = 'button', ...props }: Look & ComponentProps<'button'>) {
  return <button type={type} className={buttonClass(variant, size, className)} {...props} />;
}

/** A Next link that looks like a button. */
export function ButtonLink({ variant = 'secondary', size, className = '', ...props }: Look & ComponentProps<typeof Link>) {
  return <Link className={buttonClass(variant, size, className)} {...props} />;
}
