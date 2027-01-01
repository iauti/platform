import { getLocale, getTranslations } from 'next-intl/server';
import { redirect as localRedirect } from '@/i18n/navigation';
import { session } from '@/lib/projects';

export async function generateMetadata() {
  const t = await getTranslations('Projects');
  return { title: t('dashboardTitle') };
}

/** The way in after sign-in: admins land on the overview; others open their first project or create one. */
export default async function Dashboard() {
  const { projects, isAdmin } = await session();
  const first = projects[0];
  localRedirect({ locale: await getLocale(), href: isAdmin ? '/admin' : first ? `/p/${first.slug}` : '/new' });
}
