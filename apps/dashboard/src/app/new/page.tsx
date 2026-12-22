import type { Metadata } from 'next';
import Link from 'next/link';
import { session } from '@/lib/projects';
import { apiHostFor } from '@/lib/snippets';
import { AddAppWizard } from './wizard';

export const metadata: Metadata = { title: 'Add an app' };

export default async function NewProject() {
  const { projects, user } = await session();
  return (
    <main className="flex min-h-screen items-start justify-center px-4 py-8 sm:items-center">
      <div className="w-full max-w-3xl">
        <div className="rounded-lg border border-line bg-white p-5 sm:p-6">
          <AddAppWizard apiHost={apiHostFor(process.env.NEXT_PUBLIC_SUPABASE_URL)} first={projects.length === 0} />
        </div>
        <div className="mt-3 flex items-center justify-between px-1 text-xs text-gray-500">
          <span>Signed in as {user.email}</span>
          {projects.length ? <Link href="/" className="text-accent">Back to projects</Link> : (
            <form action="/auth/signout" method="post"><button className="text-accent">Sign out</button></form>
          )}
        </div>
      </div>
    </main>
  );
}
