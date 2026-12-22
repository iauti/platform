'use client';
import { useState } from 'react';
import { supabaseBrowser } from '@/lib/supabase/browser';
import { button, ErrorNote, input } from '@/components/ui';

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
      <div className="rounded-md bg-accent-soft px-3 py-3 text-accent">
        Check <b>{email}</b> for the sign-in link. Open it in this browser.
      </div>
    );
  }
  return (
    <form onSubmit={send} className="space-y-3">
      {problem ? <ErrorNote>{problem}</ErrorNote> : null}
      <input className={input} type="email" required autoFocus placeholder="you@company.com" value={email} onChange={(e) => setEmail(e.target.value)} />
      <button className={`${button} w-full`} disabled={state === 'sending'}>
        {state === 'sending' ? 'Sending…' : 'Email me a link'}
      </button>
    </form>
  );
}
