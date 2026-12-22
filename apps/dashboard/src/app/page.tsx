import { redirect } from 'next/navigation';
import { session } from '@/lib/projects';

/** Signed in: admins land on the overview; others open their first project or create one. */
export default async function Home() {
  const { projects, isAdmin } = await session();
  const first = projects[0];
  redirect(isAdmin ? '/admin' : first ? `/p/${first.slug}` : '/new');
}
