import { redirect } from 'next/navigation';
import { session } from '@/lib/projects';

/** Signed in: open the first project, or ask to create one. */
export default async function Home() {
  const { projects } = await session();
  const first = projects[0];
  redirect(first ? `/p/${first.slug}` : '/new');
}
