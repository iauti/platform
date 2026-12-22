'use client';
import { input } from '@/components/ui';
import { normalize, seedManifest, type FeedbackEmail, type NewAppInput } from '@/lib/new-app';

export function DefaultsStep({ value, onChange }: { value: NewAppInput; onChange: (v: NewAppInput) => void }) {
  const seed = value.seed;
  const set = (patch: Partial<NewAppInput['seed']>) => onChange({ ...value, seed: { ...seed, ...patch } });
  const anyPlatform = value.ios.enabled || value.android.enabled;
  const versions = [value.ios.enabled && value.ios.version ? `iOS ${value.ios.version}` : null, value.android.enabled && value.android.version ? `Android ${value.android.version}` : null].filter(Boolean);
  const preview = JSON.stringify(seedManifest(normalize(value)), null, 2);

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_minmax(0,22rem)]">
      <div className="space-y-5">
        <fieldset className="space-y-2">
          <legend className="mb-1 text-xs font-semibold tracking-wide text-gray-400 uppercase">Update rules</legend>
          <Check checked={seed.stores} onChange={(stores) => set({ stores })} disabled={!anyPlatform}
            label="Store links and minimum OS" hint="Where the Update button sends people, and the OS the current version needs." />
          <Check checked={seed.latest} onChange={(latest) => set({ latest })} disabled={!versions.length}
            label={versions.length ? `Current version as latest (${versions.join(', ')})` : 'Current version as latest'}
            hint={versions.length ? 'Installs below it get a dismissible prompt. Nothing is required or blocked until you add a minimum or a rule.' : 'Add a current version in the previous step to use it.'} />
        </fieldset>

        <fieldset className="space-y-2">
          <legend className="mb-1 text-xs font-semibold tracking-wide text-gray-400 uppercase">Feedback</legend>
          <Check checked={seed.feedback} onChange={(feedback) => set({ feedback })} label="Let users send feedback from the app" hint="Reports land in this project's inbox, with replies back to the app." />
          {seed.feedback ? (
            <div className="ml-6 space-y-2">
              <label className="block max-w-xs">
                <span className="mb-1 block text-xs font-medium text-gray-600">Email field</span>
                <select className={input} value={seed.feedbackEmail} onChange={(e) => set({ feedbackEmail: e.target.value as FeedbackEmail })}>
                  <option value="optional">Optional: users may leave an email</option>
                  <option value="required">Required: you can always answer by email</option>
                  <option value="hidden">Hidden: replies only in the app</option>
                </select>
              </label>
              <Check checked={seed.screenshot} onChange={(screenshot) => set({ screenshot })} label="Offer to attach a screenshot" />
              <Check checked={seed.shake} onChange={(shake) => set({ shake })} label="Shake to send feedback" />
            </div>
          ) : null}
        </fieldset>
        <p className="text-xs text-gray-500">Everything here is revision 1 of the manifest. Change it any time under Update rules.</p>
      </div>

      <div>
        <div className="mb-1 text-xs font-medium text-gray-500">First manifest (the server adds the app id and version)</div>
        <pre className="max-h-80 overflow-auto rounded-md bg-gray-900 p-3 font-mono text-xs leading-5 text-gray-100" aria-label="Manifest preview" tabIndex={0}>{preview}</pre>
      </div>
    </div>
  );
}

function Check({ checked, onChange, label, hint, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string; disabled?: boolean }) {
  return (
    <label className={`flex gap-2 ${disabled ? 'opacity-50' : 'cursor-pointer'}`}>
      <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-[var(--color-accent)]" checked={checked && !disabled} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span>
        <span className="block text-sm text-gray-900">{label}</span>
        {hint ? <span className="block text-xs text-gray-500">{hint}</span> : null}
      </span>
    </label>
  );
}
