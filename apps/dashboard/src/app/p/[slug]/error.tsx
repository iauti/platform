'use client';

export default function ProjectError({ error, reset }: { error: Error; reset: () => void }) {
  return (
    <div className="rounded-lg border border-red-200 bg-white p-6">
      <h1 className="font-semibold text-red-700">Could not load this page</h1>
      <p className="mt-1 text-gray-600">{error.message}</p>
      <button onClick={reset} className="mt-3 text-accent">Try again</button>
    </div>
  );
}
