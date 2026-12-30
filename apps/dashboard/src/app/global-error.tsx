'use client';
// Last-resort error page: replaces the root layout when it fails, and reports the error to Sentry.
import * as Sentry from '@sentry/nextjs';
import { useEffect } from 'react';
import './globals.css';

export default function GlobalError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);
  return (
    <html lang="en">
      <body className="bg-ground font-sans text-body text-ink">
        <main className="mx-auto flex min-h-screen max-w-[480px] flex-col items-start justify-center gap-4 px-6">
          <h1 className="text-heading font-bold text-ink">Something went wrong.</h1>
          <p className="text-body text-body-2">The error was reported. Try again, or come back in a minute.</p>
          <button type="button" onClick={() => retry()} className="rounded-full border border-line px-4 py-2 text-body font-medium text-ink">
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
