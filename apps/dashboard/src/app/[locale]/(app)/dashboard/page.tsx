import type { Metadata } from 'next';
import { getLocale } from 'next-intl/server';
import { redirect as localRedirect } from '@/i18n/navigation';
import { session } from '@/lib/projects';

export const metadata: Metadata = { title: 'Dashboard' };

/** The way in after sign-in: admins land on the overview; others open their first project or create one. */
export default async function Dashboard() {
  const { projects, isAdmin } = await session();
  const first = projects[0];
  localRedirect({ locale: await getLocale(), href: isAdmin ? '/admin' : first ? `/p/${first.slug}` : '/new' });
}
