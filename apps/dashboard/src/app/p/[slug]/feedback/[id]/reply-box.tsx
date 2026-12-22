'use client';
import { useActionState, useEffect, useRef } from 'react';
import { button, ErrorNote } from '@/components/ui';
import { sendReply, type ReplyState } from '../actions';

export function ReplyBox({ project, report, slug }: { project: string; report: string; slug: string }) {
  const [state, action, pending] = useActionState<ReplyState, FormData>(sendReply, { error: null, sent: 0 });
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.sent) form.current?.reset();
  }, [state.sent]);
  return (
    <form ref={form} action={action} className="space-y-2">
      <input type="hidden" name="project" value={project} />
      <input type="hidden" name="report" value={report} />
      <input type="hidden" name="slug" value={slug} />
      {state.error ? <ErrorNote>{state.error}</ErrorNote> : null}
      <textarea
        name="body"
        rows={4}
        maxLength={8000}
        required
        placeholder="Reply to the user. They see it in the app's feedback thread."
        className="w-full rounded-md border border-line px-3 py-2 outline-none focus:border-accent focus:ring-2 focus:ring-accent/20"
      />
      <div className="flex items-center justify-between">
        <span className="text-xs text-gray-400">Sending marks the report as replied.</span>
        <button className={button} disabled={pending}>{pending ? 'Sending…' : 'Send reply'}</button>
      </div>
    </form>
  );
}
