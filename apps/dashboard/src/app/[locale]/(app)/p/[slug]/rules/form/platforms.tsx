'use client';
import { useId, useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { Button, Card, Notice, buttonClass, dangerAction, errorClass, eyebrow, fieldClass, textLink } from '@/components/ui';
import {
  isObj, KNOWN_PLATFORMS, platformName, setKey, storeIdFrom, storeIdKind, storeIdPlaceholder, storeUrlFor, VERSION_RE, type Obj,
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
  const t = useTranslations('Rules.platforms');
  const keys = Object.keys(platforms);
  const missing = KNOWN_PLATFORMS.filter((p) => !keys.includes(p.key));
  const [custom, setCustom] = useState('');
  const add = (k: string) => onChange({ ...platforms, [k]: {} });

  return (
    <div className="space-y-4">
      <p className="text-control text-muted">{t.rich('intro', { b: (c) => <b>{c}</b> })}</p>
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
            if (!confirm(t('confirmRemove', { platform: platformName(k) }))) return;
            const next = { ...platforms };
            delete next[k];
            onChange(next);
          }}
        />
      ))}
      <div className="flex flex-wrap items-center gap-2 rounded-card border border-dashed border-accent-line bg-surface p-4">
        <span className="text-control font-semibold text-body-2">{t('add')}</span>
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
          <input value={custom} onChange={(e) => setCustom(e.target.value)} aria-label={t('other')} placeholder={t('otherPlaceholder')} className={fieldClass('sm', 'w-44! shrink-0 font-mono')} />
          <Button type="submit" variant="secondary" size="sm" disabled={!custom.trim()}>{t('addOther')}</Button>
        </form>
      </div>
    </div>
  );
}

function PlatformCard({ platform, value, onChange, onRemove, locale, seen, versions }: { platform: string; value: Obj; onChange: (v: Obj) => void; onRemove: () => void; locale: string; seen?: string; versions: string[] }) {
  const t = useTranslations('Rules.platforms');
  const listId = useId();
  const set = (k: string, v: unknown) => onChange(setKey(value, k, v));
  const url = typeof value.storeUrl === 'string' ? value.storeUrl : '';
  const idKind = storeIdKind(platform);
  const idLabel = idKind === 'package' ? t('packageName') : idKind === 'appStore' ? t('appStoreId') : null;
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
      actions={<button type="button" onClick={onRemove} className={dangerAction}>{t('remove')}</button>}
    >
      {/* Columns follow the card's width (container query), not the screen's. */}
      <div data-card-body="" className="@container"><div className="grid gap-6 px-5 pb-6 sm:px-6 @2xl:grid-cols-2">
        <div className="space-y-4">
          <div className={eyebrow}>{known?.store ? t('storeLink', { store: known.store }) : platform === 'web' ? t('websiteLink') : t('storeLinkGeneric')}</div>
          {idLabel ? (
            <Field label={idLabel} hint={apple ? t('appStoreIdHint') : t('packageHint')}>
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
                    {pending ? t('checking') : t('checkStore')}
                  </button>
                ) : null}
              </div>
            </Field>
          ) : null}
          <Field label={t('storeUrl')} hint={t('storeUrlHint')}>
            <div className="flex gap-2">
              <TextInput mono value={url} placeholder={platform === 'web' ? 'https://app.example.com' : 'https://…'} onChange={(v) => { set('storeUrl', v); setIdText(storeIdFrom(platform, v)); }} />
              {url && /^https?:\/\//.test(url) ? <a href={url} target="_blank" rel="noreferrer" className={buttonClass('secondary', 'md', 'shrink-0')}>{t('open')}</a> : null}
            </div>
          </Field>
          {lookup ? (
            lookup.ok ? (
              <Notice tone="info">
                {t.rich('lookup', { name: lookup.name, version: lookup.version, b: (c) => <b>{c}</b>, code: (c) => <span className="font-mono">{c}</span> })}
                {lookup.minimumOs ? t('lookupOs', { platform: platformName(platform), os: lookup.minimumOs }) : null}.
                <div className="mt-1 flex flex-wrap gap-2">
                  {value.latest !== lookup.version ? <button type="button" className={textLink} onClick={() => set('latest', lookup.version)}>{t('useLatest', { version: lookup.version })}</button> : <span>{t('latestMatches')}</span>}
                  {lookup.minimumOs && value.minOs !== lookup.minimumOs ? <button type="button" className={textLink} onClick={() => set('minOs', lookup.minimumOs)}>{t('setMinOs', { os: lookup.minimumOs })}</button> : null}
                </div>
              </Notice>
            ) : <Notice tone="danger">{lookup.error}</Notice>
          ) : null}
        </div>

        <div className="space-y-4">
          <div className={eyebrow}>{t('versions')}</div>
          <datalist id={listId}>{versions.map((v) => <option key={v} value={v} />)}</datalist>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('minimum')} hint={bad(value.minimum) ? <span className={errorClass}>{t('notVersion')}</span> : undefined}>
              <TextInput mono list={listId} invalid={bad(value.minimum)} value={value.minimum as string} placeholder="0.1.0" onChange={(v) => set('minimum', v)} />
            </Field>
            <Field
              label={t('latest')}
              hint={bad(value.latest) ? <span className={errorClass}>{t('notVersion')}</span> : seen && seen !== value.latest ? <button type="button" className={`${textLink} text-left`} onClick={() => set('latest', seen)}>{t('newestSeen', { version: seen })}</button> : t('latestHint')}
            >
              <TextInput mono list={listId} invalid={bad(value.latest)} value={value.latest as string} placeholder="0.2.0" onChange={(v) => set('latest', v)} />
            </Field>
            <Field label={t('minOs')} hint={t('minOsHint')}>
              <TextInput mono value={value.minOs as string} placeholder={platform === 'android' ? '26' : '16.0'} onChange={(v) => set('minOs', v)} />
            </Field>
            <div className="hidden sm:block" />
            <Field label={t('skip')} hint={t('skipHint')}>
              <ListInput value={value.skip as string[]} placeholder="0.1.9" onChange={(v) => set('skip', v)} />
            </Field>
            <Field label={t('exempt')} hint={t('exemptHint')}>
              <ListInput value={value.exempt as string[]} placeholder="0.0.1" onChange={(v) => set('exempt', v)} />
            </Field>
          </div>
        </div>

        <div className="@2xl:col-span-2">
          <div className={`${eyebrow} mb-2`}>{t('promptText')}</div>
          <LocalizedFields value={value.message} locale={locale} onChange={(v) => set('message', v)} labels={{ action: t('buttonDefault') }} format={value.format} onFormat={(f) => set('format', f === 'plain' ? undefined : f)} />
          <p className="mt-2 text-label text-muted">{t('emptyHint')}</p>
          <div className="mt-4"><ImageField value={value.image} onChange={(v) => set('image', v)} /></div>
        </div>
      </div></div>
    </Card>
  );
}
