'use client';
import { useActionState } from 'react';
import { useTranslations } from 'next-intl';
import { Button, ErrorNote, Input, checkbox, hintClass, labelClass, successClass } from '@/components/ui';
import { saveAutoSettings, type AutoState } from './actions';

export function AutoForm({ project, slug, newVersionDays, belowMinimumDays, allowed }: { project: string; slug: string; newVersionDays: number | null; belowMinimumDays: number | null; allowed: boolean }) {
  const t = useTranslations('Push');
  const [state, action, pending] = useActionState<AutoState, FormData>(saveAutoSettings, { error: null, saved: false });
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="project" value={project} />
      <input type="hidden" name="slug" value={slug} />
      {state.error ? <ErrorNote>{state.error}</ErrorNote> : null}
      <Row name="newVersion" days="newVersionDays" value={newVersionDays} fallback={3} min={1} disabled={!allowed && newVersionDays === null}
        label={t('auto.newVersion')} hint={t('auto.newVersionHint')} />
      <Row name="belowMinimum" days="belowMinimumDays" value={belowMinimumDays} fallback={0} min={0} disabled={!allowed && belowMinimumDays === null}
        label={t('auto.belowMinimum')} hint={t('auto.belowMinimumHint')} />
      <p className={hintClass}>{t('auto.schedule')}</p>
      <div className="flex items-center gap-3">
        <Button type="submit" size="sm" disabled={pending}>{pending ? t('auto.saving') : t('auto.save')}</Button>
        {state.saved ? <span className={successClass} role="status">{t('auto.saved')}</span> : null}
      </div>
    </form>
  );
}

function Row({ name, days, value, fallback, min, label, hint, disabled }: { name: string; days: string; value: number | null; fallback: number; min: number; label: string; hint: string; disabled: boolean }) {
  const t = useTranslations('Push');
  return (
    <div className="flex items-start gap-3">
      <input type="checkbox" id={name} name={name} defaultChecked={value !== null} disabled={disabled} className={`${checkbox} mt-0.5`} />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <label htmlFor={name} className={labelClass}>{label}</label>
        <span className={hintClass}>{hint}</span>
        <label className="mt-1 flex items-center gap-2 text-label text-muted">
          <Input name={days} type="number" min={min} max={60} defaultValue={value ?? fallback} size="sm" className="w-20" disabled={disabled} aria-label={t('auto.daysLabel', { label })} />
          {t('auto.days')}
        </label>
      </div>
    </div>
  );
}
