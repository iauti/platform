'use client';
import { useState } from 'react';
import { supabaseBrowser } from '@/lib/supabase/browser';
import { Button, ErrorNote, Field, Input, Notice } from '@/components/ui';

export function LoginForm({ next, error }: { next: string; error: string | null }) {
  const [email, setEmail] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [problem, setProblem] = useState<string | null>(error);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setState('sending');
    setProblem(null);
    const redirect = new URL('/auth/callback', window.location.origin);
    if (next.startsWith('/')) redirect.searchParams.set('next', next);
    const { error } = await supabaseBrowser().auth.signInWithOtp({
      email,
      options: { emailRedirectTo: redirect.toString() },
    });
    if (error) {
      setProblem(error.message);
      setState('idle');
    } else setState('sent');
  }

  if (state === 'sent') {
    return (
      <Notice tone="accent">
        Check <b>{email}</b> for the sign-in link. Open it in this browser.
      </Notice>
    );
  }
  return (
    <form onSubmit={send} className="mt-1 flex flex-col gap-4">
      {problem ? <ErrorNote>{problem}</ErrorNote> : null}
      <Field label="Email">
        <Input type="email" required autoFocus autoComplete="email" placeholder="you@company.com" value={email} onChange={(e) => setEmail(e.target.value)} />
      </Field>
      <Button type="submit" size="lg" className="w-full" disabled={state === 'sending'}>
        {state === 'sending' ? 'Sending…' : 'Email me a sign-in link'}
      </Button>
    </form>
  );
}
