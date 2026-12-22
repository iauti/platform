'use client';
import { CodeBlock, Field, Select, checkbox, eyebrow, hintClass, labelClass } from '@/components/ui';
import { normalize, seedManifest, type FeedbackEmail, type NewAppInput } from '@/lib/new-app';

export function DefaultsStep({ value, onChange }: { value: NewAppInput; onChange: (v: NewAppInput) => void }) {
  const seed = value.seed;
  const set = (patch: Partial<NewAppInput['seed']>) => onChange({ ...value, seed: { ...seed, ...patch } });
  const anyPlatform = value.ios.enabled || value.android.enabled;
  const versions = [value.ios.enabled && value.ios.version ? `iOS ${value.ios.version}` : null, value.android.enabled && value.android.version ? `Android ${value.android.version}` : null].filter(Boolean);
  const preview = JSON.stringify(seedManifest(normalize(value)), null, 2);

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_minmax(0,22rem)]">
      <div className="space-y-6">
        <fieldset className="space-y-3">
          <legend className={`${eyebrow} mb-2`}>Update rules</legend>
          <Check checked={seed.stores} onChange={(stores) => set({ stores })} disabled={!anyPlatform}
            label="Store links and minimum OS" hint="Where the Update button sends people, and the OS the current version needs." />
          <Check checked={seed.latest} onChange={(latest) => set({ latest })} disabled={!versions.length}
            label={versions.length ? `Current version as latest (${versions.join(', ')})` : 'Current version as latest'}
            hint={versions.length ? 'Installs below it get a dismissible prompt. Nothing is required or blocked until you add a minimum or a rule.' : 'Add a current version in the previous step to use it.'} />
        </fieldset>

        <fieldset className="space-y-3">
          <legend className={`${eyebrow} mb-2`}>Feedback</legend>
          <Check checked={seed.feedback} onChange={(feedback) => set({ feedback })} label="Let users send feedback from the app" hint="Reports land in this project's inbox, with replies back to the app." />
          {seed.feedback ? (
            <div className="ml-6 space-y-3">
              <Field label="Email field" className="max-w-xs">
                <Select value={seed.feedbackEmail} onChange={(e) => set({ feedbackEmail: e.target.value as FeedbackEmail })}>
                  <option value="optional">Optional: users may leave an email</option>
                  <option value="required">Required: you can always answer by email</option>
                  <option value="hidden">Hidden: replies only in the app</option>
                </Select>
              </Field>
              <Check checked={seed.screenshot} onChange={(screenshot) => set({ screenshot })} label="Offer to attach a screenshot" />
              <Check checked={seed.shake} onChange={(shake) => set({ shake })} label="Shake to send feedback" />
            </div>
          ) : null}
        </fieldset>
        <p className={hintClass}>Everything here is revision 1 of the manifest. Change it any time under Update rules.</p>
      </div>

      <div>
        <div className={`${labelClass} mb-1.5`}>First manifest (the server adds the app id and version)</div>
        <CodeBlock className="max-h-80 overflow-auto" aria-label="Manifest preview" tabIndex={0}>{preview}</CodeBlock>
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
