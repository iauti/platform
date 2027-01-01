'use client';
import { useEffect, useId } from 'react';
import { Field, Input, checkbox, panelClass } from '@/components/ui';
import { androidStoreUrl, iosStoreUrl, type Errors, type NewAppInput } from '@/lib/new-app';
import { SLUG_RE, slugify, type StoreApp } from '@/lib/stores';
import { checkSlug, type SlugCheck } from './actions';
import { StoreIcon } from './find-step';

interface Props {
  value: NewAppInput;
  onChange: (v: NewAppInput) => void;
  errors: Errors;
  /** The store listings the fields came from, shown above each platform. */
  sources: { ios?: StoreApp; android?: StoreApp };
  playChecking: boolean;
  slugEdited: boolean;
  onSlugEdited: () => void;
  slugState: SlugCheck | null;
  onSlugState: (s: SlugCheck | null) => void;
}

export function ConfirmStep({ value, onChange, errors, sources, playChecking, slugEdited, onSlugEdited, slugState, onSlugState }: Props) {
  const set = <K extends keyof NewAppInput>(k: K, v: NewAppInput[K]) => onChange({ ...value, [k]: v });
  const setIos = (patch: Partial<NewAppInput['ios']>) => set('ios', { ...value.ios, ...patch });
  const setAndroid = (patch: Partial<NewAppInput['android']>) => set('android', { ...value.android, ...patch });

  // Availability, debounced. Only for slugs that pass the pattern.
  const slug = value.slug;
  useEffect(() => {
    if (!SLUG_RE.test(slug)) { onSlugState(null); return; }
    if (slugState?.slug === slug) return;
    let live = true;
    const t = setTimeout(async () => {
      try {
        const r = await checkSlug(slug);
        if (live) onSlugState(r);
      } catch {
        if (live) onSlugState({ slug, available: null });
      }
    }, 350);
    return () => { live = false; clearTimeout(t); };
    // slugState is read only to skip a repeat check, so it is not a dependency.
  }, [slug]);

  const slugHint = !SLUG_RE.test(slug)
    ? 'Lower-case letters, digits and dashes. The manifest’s app id; it cannot change later.'
    : slugState?.slug !== slug
      ? 'Checking…'
      : slugState.available === true
        ? '✓ Available. It cannot change later.'
        : slugState.available === false
          ? 'Taken: pick another.'
          : 'Could not check; creating will tell.';
  const slugBad = errors.slug ?? (slugState?.slug === slug && slugState.available === false ? 'Taken: pick another.' : undefined);

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name" error={errors.name}>
          {(id, describedBy) => (
            <Input
              id={id}
              aria-describedby={describedBy}
              invalid={Boolean(errors.name)}
              value={value.name}
              maxLength={120}
              required
              autoFocus
              onChange={(e) => onChange({ ...value, name: e.target.value, ...(slugEdited ? {} : { slug: slugify(e.target.value) }) })}
              placeholder="Suitcase"
            />
          )}
        </Field>
        <Field label="Slug (app id)" error={slugBad} hint={slugBad ? undefined : slugHint} good={slugState?.slug === slug && Boolean(slugState.available)}>
          {(id, describedBy) => (
            <Input
              id={id}
              aria-describedby={describedBy}
              invalid={Boolean(slugBad)}
              mono
              value={value.slug}
              maxLength={63}
              required
              onChange={(e) => { onSlugEdited(); set('slug', e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-')); }}
              placeholder="suitcase"
            />
          )}
        </Field>
      </div>

      <PlatformBox
        title="iOS"
        store="App Store"
        enabled={value.ios.enabled}
        onToggle={(on) => setIos({ enabled: on })}
        source={sources.ios}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Text label="Bundle id" mono value={value.ios.bundleId} error={errors['ios.bundleId']} placeholder="com.example.app" onChange={(v) => setIos({ bundleId: v })} />
          <Text label="App Store id" mono value={value.ios.storeId} error={errors['ios.storeId']} placeholder="6836793095" inputMode="numeric"
            hint="The number in the store link (…/id6836793095)." onChange={(v) => setIos({ storeId: v.replace(/^id/i, '') })} />
          <Text label="Store URL" mono value={value.ios.storeUrl} error={errors['ios.storeUrl']} placeholder={iosStoreUrl({ ...value.ios, storeUrl: '' }) || 'https://apps.apple.com/app/id…'}
            hint="Empty: built from the App Store id." onChange={(v) => setIos({ storeUrl: v })} className="sm:col-span-2" />
          <Text label="Current version" mono value={value.ios.version} error={errors['ios.version']} placeholder="1.0.0" onChange={(v) => setIos({ version: v })} />
          <Text label="Minimum iOS" mono value={value.ios.minOs} error={errors['ios.minOs']} placeholder="16.0" onChange={(v) => setIos({ minOs: v })} />
        </div>
      </PlatformBox>

      <PlatformBox
        title="Android"
        store="Google Play"
        enabled={value.android.enabled}
        onToggle={(on) => setAndroid({ enabled: on })}
        source={sources.android}
        status={playChecking ? 'Looking for it on Google Play…' : undefined}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Text label="Package name" mono value={value.android.packageName} error={errors['android.packageName']} placeholder="com.example.app" onChange={(v) => setAndroid({ packageName: v })} />
          <Text label="Current version" mono value={value.android.version} error={errors['android.version']} placeholder="1.0.0"
            hint="Google Play does not publish it; type it if you want a baseline." onChange={(v) => setAndroid({ version: v })} />
          <Text label="Play URL" mono value={value.android.storeUrl} error={errors['android.storeUrl']} placeholder={androidStoreUrl({ ...value.android, storeUrl: '' }) || 'https://play.google.com/store/apps/details?id=…'}
            hint="Empty: built from the package name." onChange={(v) => setAndroid({ storeUrl: v })} className="sm:col-span-2" />
        </div>
      </PlatformBox>
    </div>
  );
}

function PlatformBox({ title, store, enabled, onToggle, source, status, children }: { title: string; store: string; enabled: boolean; onToggle: (on: boolean) => void; source?: StoreApp; status?: string; children: React.ReactNode }) {
  const id = useId();
  return (
    <fieldset className={enabled ? panelClass : 'rounded-field border border-dashed border-line-strong bg-ground'}>
      <legend className="sr-only">{title}</legend>
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <label htmlFor={id} className="flex cursor-pointer items-center gap-2.5 text-body font-bold text-ink">
          <input id={id} type="checkbox" checked={enabled} onChange={(e) => onToggle(e.target.checked)} className={checkbox} />
          {title}
          <span className="text-label font-medium text-muted">{store}</span>
        </label>
        {source ? (
          <span className="flex min-w-0 items-center gap-2 text-label text-muted">
            <StoreIcon app={source} size={24} />
            <span className="truncate">From {store}: <b className="font-semibold text-ink">{source.name}</b></span>
          </span>
        ) : status ? <span className="text-label text-muted" aria-live="polite">{status}</span> : null}
      </div>
      {enabled ? <div className="border-t border-divider p-4">{children}</div> : null}
    </fieldset>
  );
}

function Text({ label, value, onChange, error, hint, placeholder, mono, inputMode, className }: { label: string; value: string; onChange: (v: string) => void; error?: string; hint?: string; placeholder?: string; mono?: boolean; inputMode?: 'numeric' | 'text'; className?: string }) {
  return (
    <Field label={label} error={error} hint={hint} className={className}>
      {(id, describedBy) => (
        <Input
          id={id}
          aria-describedby={describedBy}
          invalid={Boolean(error)}
          mono={mono}
          inputMode={inputMode}
          value={value}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </Field>
  );
}
