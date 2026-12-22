'use client';
import { useActionState } from 'react';
import { button, ErrorNote, input } from '@/components/ui';
import { createProject, type CreateState } from './actions';

export function CreateProjectForm() {
  const [state, action, pending] = useActionState<CreateState, FormData>(createProject, { error: null, slug: '', name: '' });
  return (
    <form action={action} className="space-y-3">
      {state.error ? <ErrorNote>{state.error}</ErrorNote> : null}
      <label className="block">
        <span className="mb-1 block text-xs font-medium text-gray-600">Name</span>
        <input className={input} name="name" required maxLength={120} defaultValue={state.name} placeholder="Suitcase" />
      </label>
      <label className="block">
        <span className="mb-1 block text-xs font-medium text-gray-600">Slug (app id)</span>
        <input className={`${input} font-mono`} name="slug" required pattern="[a-z0-9][a-z0-9\-]{1,62}" defaultValue={state.slug} placeholder="suitcase" />
      </label>
      <button className={`${button} w-full`} disabled={pending}>{pending ? 'Creating…' : 'Create project'}</button>
    </form>
  );
}
