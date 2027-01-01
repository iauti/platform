import { buttonClass, type ButtonLook } from '@iauti/platform-ui';
import type { ComponentProps } from 'react';
import { Link } from '@/i18n/navigation';

/** A Next link (in the current language) that looks like a button. */
export function ButtonLink({ variant = 'secondary', size, className = '', ...props }: ButtonLook & ComponentProps<typeof Link>) {
  return <Link className={buttonClass(variant, size, className)} {...props} />;
}
