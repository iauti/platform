'use client';
// Last-resort error page: replaces the root layout when it fails, and reports the error to Sentry.
import * as Sentry from '@sentry/nextjs';
import { useEffect, useState } from 'react';
import en from '../../messages/en/Common.json';
import de from '../../messages/de/Common.json';
import './globals.css';

/** No layout and no messages here: the words come with the page, in the language of the URL. */
const WORDS = { en, de } as const;

export default function GlobalError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  const [locale, setLocale] = useState<'en' | 'de'>('en');
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);
  useEffect(() => {
    if (/^\/de(\/|$)/.test(window.location.pathname)) setLocale('de');
  }, []);
  const w = WORDS[locale];
  return (
    <html lang={locale}>
      <body className="bg-ground font-sans text-body text-ink">
        <main className="mx-auto flex min-h-screen max-w-[480px] flex-col items-start justify-center gap-4 px-6">
          <h1 className="text-heading font-bold text-ink">{w.globalError.title}</h1>
          <p className="text-body text-body-2">{w.globalError.body}</p>
          <button type="button" onClick={() => retry()} className="rounded-full border border-line px-4 py-2 text-body font-medium text-ink">
            {w.tryAgain}
          </button>
        </main>
      </body>
    </html>
  );
}
