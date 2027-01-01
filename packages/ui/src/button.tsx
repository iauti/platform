import type { ComponentProps } from 'react';
import { buttonClass, type ButtonSize, type ButtonVariant } from './styles';

export interface ButtonLook { variant?: ButtonVariant; size?: ButtonSize }

/** `type` defaults to "button": a submit button says so. */
export function Button({ variant, size, className = '', type = 'button', ...props }: ButtonLook & ComponentProps<'button'>) {
  return <button type={type} className={buttonClass(variant, size, className)} {...props} />;
}
