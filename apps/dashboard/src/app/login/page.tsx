import type { Metadata } from 'next';
import { LegalLinks } from '@/components/legal-links';
import { Logo } from '@/components/ui';
import { LoginForm } from './login-form';

export const metadata: Metadata = { title: 'Sign in' };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const { next, error } = await searchParams;
  return (
    <div className="flex min-h-screen flex-col bg-surface lg:flex-row">
      <section className="bg-brand-wash flex min-w-0 flex-col justify-between gap-8 bg-ground px-6 py-8 sm:px-10 sm:py-12 lg:flex-[1.2] lg:gap-10 lg:p-14">
        <Logo size="lg" />
        <div className="flex max-w-[520px] flex-col gap-4">
          <h1 className="text-[34px] leading-[1.1] font-extrabold tracking-display text-ink sm:text-[44px] lg:text-display">
            Updates, notices and feedback for <span className="bg-brand-text text-clip">every app you ship.</span>
          </h1>
          <p className="text-[17px] leading-relaxed text-body-2">One manifest decides what each version sees. One inbox collects what users tell you.</p>
        </div>
        <span className="hidden text-label text-muted lg:block">by IAUTI Labs · iautilabs.com</span>
      </section>
      <main className="flex min-w-0 flex-1 items-start justify-center px-6 py-10 sm:px-10 lg:items-center lg:p-14">
        <div className="flex w-full max-w-[380px] flex-col gap-4">
          <h2 className="text-[28px] font-extrabold tracking-title text-ink">Sign in</h2>
          <p className="text-body text-muted">
            {next?.startsWith('/invite/') ? 'Sign in with the address the invite was sent to. We email you a code, then you can accept.' : 'We email you a code. No password.'}
          </p>
          <LoginForm next={next ?? '/dashboard'} error={error ?? null} />
          <p className="text-label text-muted">
            By signing in you accept the <a href="/terms" className="underline underline-offset-2 hover:text-ink">terms</a> and the{' '}
            <a href="/privacy" className="underline underline-offset-2 hover:text-ink">privacy policy</a>.
          </p>
          <LegalLinks className="mt-4" />
        </div>
      </main>
    </div>
  );
}
