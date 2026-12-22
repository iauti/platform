import type { Metadata } from 'next';
import Link from 'next/link';
import { session } from '@/lib/projects';
import { CreateProjectForm } from './create-project-form';

export const metadata: Metadata = { title: 'Create project' };

export default async function NewProject() {
  const { projects, user } = await session();
  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-md rounded-lg border border-line bg-white p-6">
        <h1 className="text-lg font-semibold">{projects.length ? 'New project' : 'Create your first project'}</h1>
        <p className="mt-1 mb-5 text-gray-500">
          One project per app. The slug is the manifest&apos;s <code className="font-mono">app</code> id and cannot change later.
        </p>
        <CreateProjectForm />
        <div className="mt-5 flex items-center justify-between text-xs text-gray-500">
          <span>Signed in as {user.email}</span>
          {projects.length ? <Link href="/" className="text-accent">Back</Link> : (
            <form action="/auth/signout" method="post"><button className="text-accent">Sign out</button></form>
          )}
        </div>
      </div>
    </main>
  );
}
