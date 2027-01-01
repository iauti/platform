'use client';
import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { localeOfPath, saveMailLanguage } from '@/lib/mail-language';
import { supabaseBrowser } from '@/lib/supabase/browser';
import { Button, ErrorNote, Field, Input, Notice } from '@/components/ui';

const CODE_LENGTH = 6;

/**
 * Email sign-in. The mail carries a 6-digit code (typed here; phones offer it above the
 * keyboard) and a link to /auth/confirm that works in any browser. Neither depends on the PKCE
 * cookie of this browser, so opening the mail elsewhere is fine. A new account gets the page's
 * language as its mail language (the sign-in mail itself comes in it); signing in saves the
 * language of where they are going (lib/mail-language.ts).
 */
export function LoginForm({ next, error }: { next: string; error: string | null }) {
  const t = useTranslations('Login');
  const locale = useLocale();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'verifying'>('idle');
  const [problem, setProblem] = useState<string | null>(error);
  const target = next.startsWith('/') && !next.startsWith('//') ? next : '/dashboard';

  async function send(e?: React.FormEvent) {
    e?.preventDefault();
    setState('sending');
    setProblem(null);
    const redirect = new URL('/auth/confirm', window.location.origin);
    // Always set: the mail template appends the token with `&`.
    redirect.searchParams.set('next', target);
    const { error } = await supabaseBrowser().auth.signInWithOtp({
      email,
      // Only used when this creates the account; the sign-in mail reads it as {{ .Data.locale }}.
      options: { emailRedirectTo: redirect.toString(), data: { locale } },
    });
    if (error) {
      setProblem(error.message);
      setState('idle');
    } else {
      setCode('');
      setState('sent');
    }
  }

  async function verify(token: string) {
    setState('verifying');
    setProblem(null);
    const supabase = supabaseBrowser();
    const { data, error } = await supabase.auth.verifyOtp({ email, token, type: 'email' });
    if (error) {
      setProblem(/expired|invalid/i.test(error.message) ? t('wrongCode') : error.message);
      setState('sent');
      return;
    }
    await saveMailLanguage(supabase, localeOfPath(target), data.user);
    // A full load so the server components read the new session cookies.
    window.location.assign(target);
  }

  function onCode(value: string) {
    const digits = value.replace(/\D/g, '').slice(0, CODE_LENGTH);
    setCode(digits);
    if (digits.length === CODE_LENGTH && state === 'sent') void verify(digits);
  }

  if (state === 'sent' || state === 'verifying') {
    return (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (code.length === CODE_LENGTH) void verify(code);
        }}
        className="mt-1 flex flex-col gap-4"
      >
        <Notice tone="accent">
          {t.rich('sent', { email, b: (c) => <b>{c}</b> })}
        </Notice>
        {problem ? <ErrorNote>{problem}</ErrorNote> : null}
        <Field label={t('code')}>
          <Input
            name="code"
            autoFocus
            mono
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]*"
            maxLength={CODE_LENGTH}
            placeholder="123456"
            value={code}
            onChange={(e) => onCode(e.target.value)}
            className="text-center text-[22px] tracking-[0.4em]"
          />
        </Field>
        <Button type="submit" size="lg" className="w-full" disabled={state === 'verifying' || code.length !== CODE_LENGTH}>
          {state === 'verifying' ? t('signingIn') : t('signIn')}
        </Button>
        <div className="flex justify-between text-label text-muted">
          <button type="button" className="underline underline-offset-2 hover:text-ink" onClick={() => setState('idle')}>
            {t('otherEmail')}
          </button>
          <button type="button" className="underline underline-offset-2 hover:text-ink" onClick={() => void send()}>
            {t('newCode')}
          </button>
        </div>
      </form>
    );
  }
  return (
    <form onSubmit={send} className="mt-1 flex flex-col gap-4">
      {problem ? <ErrorNote>{problem}</ErrorNote> : null}
      <Field label={t('email')}>
        <Input type="email" required autoFocus autoComplete="email" placeholder={t('emailPlaceholder')} value={email} onChange={(e) => setEmail(e.target.value)} />
      </Field>
      <Button type="submit" size="lg" className="w-full" disabled={state === 'sending'}>
        {state === 'sending' ? t('sending') : t('sendCode')}
      </Button>
    </form>
  );
}
