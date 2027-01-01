'use client';
import { useActionState } from 'react';
import { useTranslations } from 'next-intl';
import { Button, ErrorNote, checkbox, hintClass, labelClass, successClass } from '@/components/ui';
import type { Topic } from '@/lib/notification-prefs';
import { savePreferences, type PreferencesState } from './actions';

export function NotificationsForm({ project, slug, topics, values }: { project: string; slug: string; topics: Topic[]; values: Record<string, boolean> }) {
  const t = useTranslations('Settings');
  const [state, action, pending] = useActionState<PreferencesState, FormData>(savePreferences, { error: null, saved: false });
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="project" value={project} />
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="topics" value={topics.join(',')} />
      {state.error ? <ErrorNote>{state.error}</ErrorNote> : null}
      {topics.map((id) => (
        <label key={id} className="flex cursor-pointer items-start gap-3">
          <input type="checkbox" name={id} defaultChecked={values[id] ?? true} className={`${checkbox} mt-0.5`} />
          <span className="flex flex-col gap-0.5">
            <span className={labelClass}>{t(`notifications.topics.${id}.label`)}</span>
            <span className={hintClass}>{t(`notifications.topics.${id}.hint`)}</span>
          </span>
        </label>
      ))}
      <div className="flex items-center gap-3">
        <Button type="submit" size="sm" disabled={pending}>{pending ? t('saving') : t('save')}</Button>
        {state.saved ? <span className={successClass} role="status">{t('saved')}</span> : null}
      </div>
    </form>
  );
}
