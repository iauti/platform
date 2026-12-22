import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="flex min-h-screen items-center justify-center">
      <div className="text-center">
        <h1 className="text-lg font-semibold">Project not found</h1>
        <p className="mt-1 text-gray-500">It does not exist, or you are not a member.</p>
        <Link href="/" className="mt-3 inline-block text-accent">Your projects</Link>
      </div>
    </main>
  );
}
