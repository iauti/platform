import { revalidatePath } from 'next/cache';
import { routing } from './routing';

/** revalidatePath for a dashboard path in every language (each renders at `/<locale>/…`). */
export function revalidateLocalized(path: string, type?: 'layout' | 'page') {
  for (const l of routing.locales) revalidatePath(`/${l}${path === '/' ? '' : path}`, type);
}
