'use client';
import { useEffect, useId } from 'react';
import { input } from '@/components/ui';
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
      <div className="grid gap-3 sm:grid-cols-2">
        <Labeled label="Name" error={errors.name}>
          {(id, describedBy) => (
            <input
              id={id}
              aria-describedby={describedBy}
              aria-invalid={Boolean(errors.name)}
              className={input}
              value={value.name}
              maxLength={120}
              required
              autoFocus
              onChange={(e) => onChange({ ...value, name: e.target.value, ...(slugEdited ? {} : { slug: slugify(e.target.value) }) })}
              placeholder="Suitcase"
            />
          )}
        </Labeled>
        <Labeled label="Slug (app id)" error={slugBad} hint={slugBad ? undefined : slugHint} hintTone={slugState?.slug === slug && slugState.available ? 'good' : 'muted'}>
          {(id, describedBy) => (
            <input
              id={id}
              aria-describedby={describedBy}
              aria-invalid={Boolean(slugBad)}
              className={`${input} font-mono`}
              value={value.slug}
              maxLength={63}
              required
              onChange={(e) => { onSlugEdited(); set('slug', e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-')); }}
              placeholder="suitcase"
            />
          )}
        </Labeled>
      </div>

      <PlatformBox
        title="iOS"
        store="App Store"
        enabled={value.ios.enabled}
        onToggle={(on) => setIos({ enabled: on })}
        source={sources.ios}
      >
        <div className="grid gap-3 sm:grid-cols-2">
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
        <div className="grid gap-3 sm:grid-cols-2">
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
    <fieldset className={`rounded-lg border ${enabled ? 'border-line bg-white' : 'border-dashed border-line bg-gray-50/50'}`}>
      <legend className="sr-only">{title}</legend>
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <label htmlFor={id} className="flex cursor-pointer items-center gap-2 font-medium text-gray-900">
          <input id={id} type="checkbox" checked={enabled} onChange={(e) => onToggle(e.target.checked)} className="size-4 accent-[var(--color-accent)]" />
          {title}
          <span className="text-xs font-normal text-gray-500">{store}</span>
        </label>
        {source ? (
          <span className="flex min-w-0 items-center gap-2 text-xs text-gray-500">
            <StoreIcon app={source} size={24} />
            <span className="truncate">From {store}: <b className="font-medium text-gray-700">{source.name}</b></span>
          </span>
        ) : status ? <span className="text-xs text-gray-500" aria-live="polite">{status}</span> : null}
      </div>
      {enabled ? <div className="border-t border-line p-4">{children}</div> : null}
    </fieldset>
  );
}

function Labeled({ label, error, hint, hintTone = 'muted', children, className = '' }: { label: string; error?: string; hint?: string; hintTone?: 'muted' | 'good'; children: (id: string, describedBy: string | undefined) => React.ReactNode; className?: string }) {
  const id = useId();
  const noteId = `${id}-note`;
  const note = error ?? hint;
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1 block text-xs font-medium text-gray-600">{label}</label>
      {children(id, note ? noteId : undefined)}
      {note ? (
        <p id={noteId} className={`mt-1 text-xs ${error ? 'text-red-600' : hintTone === 'good' ? 'text-emerald-700' : 'text-gray-400'}`}>{note}</p>
      ) : null}
    </div>
  );
}

function Text({ label, value, onChange, error, hint, placeholder, mono, inputMode, className }: { label: string; value: string; onChange: (v: string) => void; error?: string; hint?: string; placeholder?: string; mono?: boolean; inputMode?: 'numeric' | 'text'; className?: string }) {
  return (
    <Labeled label={label} error={error} hint={hint} className={className}>
      {(id, describedBy) => (
        <input
          id={id}
          aria-describedby={describedBy}
          aria-invalid={Boolean(error)}
          inputMode={inputMode}
          className={`${input} ${mono ? 'font-mono' : ''} ${error ? 'border-red-300' : ''}`}
          value={value}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </Labeled>
  );
}
