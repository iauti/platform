'use client';
import { useActionState } from 'react';
import { button, ErrorNote, input } from '@/components/ui';
import { renameProject, type RenameState } from './actions';

export function RenameForm({ project, slug, name }: { project: string; slug: string; name: string }) {
  const [state, action, pending] = useActionState<RenameState, FormData>(renameProject, { error: null, saved: false });
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="project" value={project} />
      <input type="hidden" name="slug" value={slug} />
      {state.error ? <ErrorNote>{state.error}</ErrorNote> : null}
      <div className="flex gap-2">
        <input className={input} name="name" defaultValue={name} required maxLength={120} />
        <button className={button} disabled={pending}>{pending ? 'Saving…' : 'Save'}</button>
      </div>
      {state.saved ? <p className="text-xs text-emerald-700">Saved.</p> : null}
    </form>
  );
}
