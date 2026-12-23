'use client';
import { useActionState } from 'react';
import { Button, ErrorNote, checkbox, hintClass, labelClass, successClass } from '@/components/ui';
import { savePreferences, type PreferencesState } from './actions';

interface Option {
  id: string;
  label: string;
  hint: string;
}

export function NotificationsForm({ project, slug, options, values }: { project: string; slug: string; options: Option[]; values: Record<string, boolean> }) {
  const [state, action, pending] = useActionState<PreferencesState, FormData>(savePreferences, { error: null, saved: false });
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="project" value={project} />
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="topics" value={options.map((o) => o.id).join(',')} />
      {state.error ? <ErrorNote>{state.error}</ErrorNote> : null}
      {options.map((o) => (
        <label key={o.id} className="flex cursor-pointer items-start gap-3">
          <input type="checkbox" name={o.id} defaultChecked={values[o.id] ?? true} className={`${checkbox} mt-0.5`} />
          <span className="flex flex-col gap-0.5">
            <span className={labelClass}>{o.label}</span>
            <span className={hintClass}>{o.hint}</span>
          </span>
        </label>
      ))}
      <div className="flex items-center gap-3">
        <Button type="submit" size="sm" disabled={pending}>{pending ? 'Saving…' : 'Save'}</Button>
        {state.saved ? <span className={successClass} role="status">Saved.</span> : null}
      </div>
    </form>
  );
}
