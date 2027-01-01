'use client';
import { useTranslations } from 'next-intl';
import { JsonEditor } from '@/components/json-editor';
import { Field, Select, checkbox, eyebrow, hintClass, labelClass } from '@/components/ui';
import { normalize, seedManifest, type FeedbackEmail, type NewAppInput } from '@/lib/new-app';

export function DefaultsStep({ value, onChange }: { value: NewAppInput; onChange: (v: NewAppInput) => void }) {
  const t = useTranslations('NewApp.defaults');
  const seed = value.seed;
  const set = (patch: Partial<NewAppInput['seed']>) => onChange({ ...value, seed: { ...seed, ...patch } });
  const anyPlatform = value.ios.enabled || value.android.enabled;
  const versions = [value.ios.enabled && value.ios.version ? `iOS ${value.ios.version}` : null, value.android.enabled && value.android.version ? `Android ${value.android.version}` : null].filter(Boolean);
  const preview = JSON.stringify(seedManifest(normalize(value)), null, 2);

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_minmax(0,22rem)]">
      <div className="space-y-6">
        <fieldset className="space-y-3">
          <legend className={`${eyebrow} mb-2`}>{t('rules')}</legend>
          <Check checked={seed.stores} onChange={(stores) => set({ stores })} disabled={!anyPlatform}
            label={t('stores')} hint={t('storesHint')} />
          <Check checked={seed.latest} onChange={(latest) => set({ latest })} disabled={!versions.length}
            label={versions.length ? t('latestWith', { versions: versions.join(', ') }) : t('latest')}
            hint={versions.length ? t('latestHint') : t('latestNeedsVersion')} />
        </fieldset>

        <fieldset className="space-y-3">
          <legend className={`${eyebrow} mb-2`}>{t('feedback')}</legend>
          <Check checked={seed.feedback} onChange={(feedback) => set({ feedback })} label={t('feedbackOn')} hint={t('feedbackHint')} />
          {seed.feedback ? (
            <div className="ml-6 space-y-3">
              <Field label={t('emailField')} className="max-w-xs">
                <Select value={seed.feedbackEmail} onChange={(e) => set({ feedbackEmail: e.target.value as FeedbackEmail })}>
                  <option value="optional">{t('emailOptional')}</option>
                  <option value="required">{t('emailRequired')}</option>
                  <option value="hidden">{t('emailHidden')}</option>
                </Select>
              </Field>
              <Check checked={seed.screenshot} onChange={(screenshot) => set({ screenshot })} label={t('screenshot')} />
              <Check checked={seed.shake} onChange={(shake) => set({ shake })} label={t('shake')} />
            </div>
          ) : null}
        </fieldset>
        <p className={hintClass}>{t('revision')}</p>
      </div>

      <div>
        <div className={`${labelClass} mb-1.5`}>{t('manifest')}</div>
        <JsonEditor readOnly tone="dark" value={preview} maxHeight="20rem" label={t('manifestLabel')} />
      </div>
    </div>
  );
}

function Check({ checked, onChange, label, hint, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string; disabled?: boolean }) {
  return (
    <label className={`flex gap-2.5 ${disabled ? 'opacity-50' : 'cursor-pointer'}`}>
      <input type="checkbox" className={`${checkbox} mt-0.5`} checked={checked && !disabled} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span>
        <span className="block text-control font-semibold text-ink">{label}</span>
        {hint ? <span className={hintClass}>{hint}</span> : null}
      </span>
    </label>
  );
}
