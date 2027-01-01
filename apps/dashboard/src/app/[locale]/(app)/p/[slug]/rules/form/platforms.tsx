'use client';
import { useId, useState, useTransition } from 'react';
import { Button, Card, Notice, buttonClass, dangerAction, errorClass, eyebrow, fieldClass, textLink } from '@/components/ui';
import {
  isObj, KNOWN_PLATFORMS, platformName, setKey, storeIdFrom, storeIdLabel, storeIdPlaceholder, storeUrlFor, VERSION_RE, type Obj,
} from '@/lib/manifest-form';
import { lookupAppStore, type StoreLookup } from '../actions';
import { Field, ImageField, ListInput, LocalizedFields, TextInput } from './fields';

interface Props {
  platforms: Obj;
  onChange: (p: Obj) => void;
  locale: string;
  /** Highest version seen per platform in check-ins, to suggest "latest". */
  seen: Record<string, string>;
  versions?: Record<string, string[]>;
}

export function PlatformsSection({ platforms, onChange, locale, seen, versions = {} }: Props) {
  const keys = Object.keys(platforms);
  const missing = KNOWN_PLATFORMS.filter((p) => !keys.includes(p.key));
  const [custom, setCustom] = useState('');
  const add = (k: string) => onChange({ ...platforms, [k]: {} });

  return (
    <div className="space-y-4">
      <p className="text-control text-muted">
        One entry per platform your app ships on. Users below <b>minimum</b> must update; users below <b>latest</b> get a dismissible prompt.
        The store link is where the update button sends them. Rules below can override this per group of users.
      </p>
      {keys.map((k) => (
        <PlatformCard
          key={k}
          platform={k}
          value={isObj(platforms[k]) ? (platforms[k] as Obj) : {}}
          locale={locale}
          seen={seen[k]}
          versions={versions[k] ?? []}
          onChange={(v) => onChange({ ...platforms, [k]: v })}
          onRemove={() => {
            if (!confirm(`Remove ${platformName(k)}? Apps on it stop getting update prompts from these settings.`)) return;
            const next = { ...platforms };
            delete next[k];
            onChange(next);
          }}
        />
      ))}
      <div className="flex flex-wrap items-center gap-2 rounded-card border border-dashed border-accent-line bg-surface p-4">
        <span className="text-control font-semibold text-body-2">Add platform:</span>
        {missing.map((p) => (
          <Button key={p.key} variant="secondary" size="sm" onClick={() => add(p.key)}>+ {p.label}</Button>
        ))}
        <form
          className="flex items-center gap-1"
          onSubmit={(e) => {
            e.preventDefault();
            const k = custom.trim().toLowerCase();
            if (/^[a-z][a-z0-9-]{1,30}$/.test(k) && !keys.includes(k)) { add(k); setCustom(''); }
          }}
        >
          <input value={custom} onChange={(e) => setCustom(e.target.value)} aria-label="Other platform" placeholder="other, e.g. windows" className={fieldClass('sm', 'w-44! shrink-0 font-mono')} />
          <Button type="submit" variant="secondary" size="sm" disabled={!custom.trim()}>Add</Button>
        </form>
      </div>
    </div>
  );
}

function PlatformCard({ platform, value, onChange, onRemove, locale, seen, versions }: { platform: string; value: Obj; onChange: (v: Obj) => void; onRemove: () => void; locale: string; seen?: string; versions: string[] }) {
  const listId = useId();
  const set = (k: string, v: unknown) => onChange(setKey(value, k, v));
  const url = typeof value.storeUrl === 'string' ? value.storeUrl : '';
  const idLabel = storeIdLabel(platform);
  const [idText, setIdText] = useState(() => storeIdFrom(platform, url));
  const [lookup, setLookup] = useState<StoreLookup | null>(null);
  const [pending, start] = useTransition();
  const known = KNOWN_PLATFORMS.find((p) => p.key === platform);
  const apple = platform === 'ios' || platform === 'macos';
  const appleId = storeIdFrom(platform, url) || idText;
  const bad = (v: unknown) => typeof v === 'string' && v !== '' && !VERSION_RE.test(v);

  return (
    <Card
      title={<span>{platformName(platform)} <span className="ml-1 font-mono text-label font-medium text-muted">{platform}</span></span>}
      actions={<button type="button" onClick={onRemove} className={dangerAction}>Remove</button>}
    >
      {/* Columns follow the card's width (container query), not the screen's. */}
      <div data-card-body="" className="@container"><div className="grid gap-6 px-5 pb-6 sm:px-6 @2xl:grid-cols-2">
        <div className="space-y-4">
          <div className={eyebrow}>{known?.store ?? 'Store'} link</div>
          {idLabel ? (
            <Field label={idLabel} hint={apple ? 'The number in your App Store URL (…/id6836793095). Find it in App Store Connect → App Information.' : 'Your applicationId, as in the Play Console.'}>
              <div className="flex gap-2">
                <input
                  inputMode={apple ? 'numeric' : 'text'}
                  value={idText}
                  placeholder={storeIdPlaceholder(platform)}
                  onChange={(e) => {
                    setIdText(e.target.value);
                    const built = storeUrlFor(platform, e.target.value);
                    if (built) set('storeUrl', built);
                  }}
                  className={fieldClass('md', 'font-mono')}
                />
                {apple ? (
                  <button
                    type="button"
                    className={buttonClass('secondary', 'md', 'shrink-0')}
                    disabled={pending || !appleId}
                    onClick={() => start(async () => setLookup(await lookupAppStore(appleId)))}
                  >
                    {pending ? 'Checking…' : 'Check store'}
                  </button>
                ) : null}
              </div>
            </Field>
          ) : null}
          <Field label="Store URL" hint="Where the Update button opens. Filled from the ID above, or paste any link (TestFlight, a website).">
            <div className="flex gap-2">
              <TextInput mono value={url} placeholder={platform === 'web' ? 'https://app.example.com' : 'https://…'} onChange={(v) => { set('storeUrl', v); setIdText(storeIdFrom(platform, v)); }} />
              {url && /^https?:\/\//.test(url) ? <a href={url} target="_blank" rel="noreferrer" className={buttonClass('secondary', 'md', 'shrink-0')}>Open ↗</a> : null}
            </div>
          </Field>
          {lookup ? (
            lookup.ok ? (
              <Notice tone="info">
                <b>{lookup.name}</b>: the store serves <span className="font-mono">{lookup.version}</span>
                {lookup.minimumOs ? <> (needs {platformName(platform)} {lookup.minimumOs})</> : null}.
                <div className="mt-1 flex flex-wrap gap-2">
                  {value.latest !== lookup.version ? <button type="button" className={textLink} onClick={() => set('latest', lookup.version)}>Use {lookup.version} as latest</button> : <span>Latest matches the store.</span>}
                  {lookup.minimumOs && value.minOs !== lookup.minimumOs ? <button type="button" className={textLink} onClick={() => set('minOs', lookup.minimumOs)}>Set minimum OS to {lookup.minimumOs}</button> : null}
                </div>
              </Notice>
            ) : <Notice tone="danger">{lookup.error}</Notice>
          ) : null}
        </div>

        <div className="space-y-4">
          <div className={eyebrow}>Versions</div>
          <datalist id={listId}>{versions.map((v) => <option key={v} value={v} />)}</datalist>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Minimum (must update below)" hint={bad(value.minimum) ? <span className={errorClass}>Not a version like 1.4.2</span> : undefined}>
              <TextInput mono list={listId} invalid={bad(value.minimum)} value={value.minimum as string} placeholder="0.1.0" onChange={(v) => set('minimum', v)} />
            </Field>
            <Field
              label="Latest (prompt below)"
              hint={bad(value.latest) ? <span className={errorClass}>Not a version like 1.4.2</span> : seen && seen !== value.latest ? <button type="button" className={`${textLink} text-left`} onClick={() => set('latest', seen)}>Newest seen in check-ins: {seen}</button> : 'Only once it is live in the store.'}
            >
              <TextInput mono list={listId} invalid={bad(value.latest)} value={value.latest as string} placeholder="0.2.0" onChange={(v) => set('latest', v)} />
            </Field>
            <Field label="Minimum OS for latest" hint="Older OS: no prompt, since they cannot install it.">
              <TextInput mono value={value.minOs as string} placeholder={platform === 'android' ? '26' : '16.0'} onChange={(v) => set('minOs', v)} />
            </Field>
            <div className="hidden sm:block" />
            <Field label="Skip versions" hint="Never prompt users on these.">
              <ListInput value={value.skip as string[]} placeholder="0.1.9" onChange={(v) => set('skip', v)} />
            </Field>
            <Field label="Exempt versions" hint="No outcome at all (internal builds).">
              <ListInput value={value.exempt as string[]} placeholder="0.0.1" onChange={(v) => set('exempt', v)} />
            </Field>
          </div>
        </div>

        <div className="@2xl:col-span-2">
          <div className={`${eyebrow} mb-2`}>Update prompt text</div>
          <LocalizedFields value={value.message} locale={locale} onChange={(t) => set('message', t)} labels={{ action: 'Button (default: Update)' }} format={value.format} onFormat={(f) => set('format', f === 'plain' ? undefined : f)} />
          <p className="mt-2 text-label text-muted">Left empty, the apps show their own title and a short line explaining why, in the user&apos;s language.</p>
          <div className="mt-4"><ImageField value={value.image} onChange={(v) => set('image', v)} /></div>
        </div>
      </div></div>
    </Card>
  );
}
