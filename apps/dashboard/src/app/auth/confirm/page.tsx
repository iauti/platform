import type { Metadata } from 'next';
import { Button, Logo } from '@/components/ui';

export const metadata: Metadata = { title: 'Sign in', robots: { index: false } };

/**
 * The sign-in mail's link lands here. Signing in waits for this button (a POST to
 * /auth/callback), so mail scanners that open links cannot use the one-time token up, and the
 * hashed token works in whatever browser or device opens the mail.
 */
export default async function ConfirmPage({ searchParams }: { searchParams: Promise<{ token_hash?: string; type?: string; next?: string }> }) {
  const { token_hash, type, next } = await searchParams;
  return (
    <main className="flex min-h-screen items-start justify-center bg-surface px-6 py-16 sm:items-center">
      <div className="flex w-full max-w-[380px] flex-col gap-4">
        <Logo size="lg" />
        <h1 className="text-[28px] font-extrabold tracking-title text-ink">Sign in</h1>
        {token_hash && type ? (
          <form method="post" action="/auth/callback" className="flex flex-col gap-4">
            <p className="text-body text-muted">Continue to sign in to IAUTI Platform in this browser.</p>
            <input type="hidden" name="token_hash" value={token_hash} />
            <input type="hidden" name="type" value={type} />
            <input type="hidden" name="next" value={next ?? '/dashboard'} />
            <Button type="submit" size="lg" className="w-full" autoFocus>
              Continue
            </Button>
          </form>
        ) : (
          <p className="text-body text-muted">
            This link is incomplete. <a href="/login" className="underline underline-offset-2 hover:text-ink">Ask for a new code</a>.
          </p>
        )}
      </div>
    </main>
  );
}
