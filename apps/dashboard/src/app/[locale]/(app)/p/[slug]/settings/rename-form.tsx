'use client';
import { useActionState } from 'react';
import { Button, ErrorNote, Input, successClass } from '@/components/ui';
import { renameProject, type RenameState } from './actions';

export function RenameForm({ project, slug, name }: { project: string; slug: string; name: string }) {
  const [state, action, pending] = useActionState<RenameState, FormData>(renameProject, { error: null, saved: false });
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="project" value={project} />
      <input type="hidden" name="slug" value={slug} />
      {state.error ? <ErrorNote>{state.error}</ErrorNote> : null}
      <div className="flex gap-2">
        <Input name="name" aria-label="Name" defaultValue={name} required maxLength={120} />
        <Button type="submit" disabled={pending}>{pending ? 'Saving…' : 'Save'}</Button>
      </div>
      {state.saved ? <p className={successClass} role="status">Saved.</p> : null}
    </form>
  );
}
