'use client';
import { useActionState } from 'react';
import { useTranslations } from 'next-intl';
import { Button, ErrorNote, Input, successClass } from '@/components/ui';
import { renameProject, type RenameState } from './actions';

export function RenameForm({ project, slug, name }: { project: string; slug: string; name: string }) {
  const t = useTranslations('Settings');
  const [state, action, pending] = useActionState<RenameState, FormData>(renameProject, { error: null, saved: false });
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="project" value={project} />
      <input type="hidden" name="slug" value={slug} />
      {state.error ? <ErrorNote>{state.error}</ErrorNote> : null}
      <div className="flex gap-2">
        <Input name="name" aria-label={t('project.name')} defaultValue={name} required maxLength={120} />
        <Button type="submit" disabled={pending}>{pending ? t('saving') : t('save')}</Button>
      </div>
      {state.saved ? <p className={successClass} role="status">{t('saved')}</p> : null}
    </form>
  );
}
