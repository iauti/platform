'use client';
import { useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { ErrorNote, Pill, cardClass, fieldClass, hintClass, table, textLink } from '@/components/ui';
import type { FindNote, FindResult, StoreApp } from '@/lib/stores';
import { findApps } from './actions';

/** App Store countries the search offers; names in `NewApp.countries`. */
export const COUNTRIES = ['us', 'gb', 'de', 'at', 'ch', 'fr', 'it', 'es', 'nl', 'pl', 'ro', 'md', 'ua', 'ca', 'au', 'jp', 'br', 'in'] as const;

export function StoreIcon({ app, size = 40 }: { app: Pick<StoreApp, 'icon' | 'name'>; size?: number }) {
  return app.icon ? (
    // Loaded straight from Apple's / Google's CDN; no referrer so they do not learn the dashboard URL.
    <img src={app.icon} alt="" width={size} height={size} referrerPolicy="no-referrer" loading="lazy" className="shrink-0 rounded-[22%] border border-line bg-ground" />
  ) : (
    <span aria-hidden style={{ width: size, height: size }} className="flex shrink-0 items-center justify-center rounded-[22%] bg-accent-soft text-heading font-extrabold text-accent-text">
      {app.name.slice(0, 1).toUpperCase()}
    </span>
  );
}

export const platformLabel = (p: StoreApp['platform']) => (p === 'ios' ? 'App Store' : 'Google Play');

interface Props {
  query: string;
  country: string;
  result: FindResult | null;
  onQuery: (q: string) => void;
  onCountry: (c: string) => void;
  onResult: (r: FindResult) => void;
  onPick: (app: StoreApp, all: StoreApp[]) => void;
  onSkip: () => void;
}

export function FindStep({ query, country, result, onQuery, onCountry, onResult, onPick, onSkip }: Props) {
  const t = useTranslations('NewApp.find');
  const countries = useTranslations('NewApp.countries');
  const [pending, start] = useTransition();
  const [searched, setSearched] = useState(query);
  const note = (n: FindNote) =>
    n.kind === 'playNoSearch'
      ? t('notes.playNoSearch')
      : t('notes.failed', { store: n.store, reason: n.reason === 'timeout' ? t('notes.timeout') : typeof n.reason === 'number' ? t('notes.status', { status: n.reason }) : n.reason });
  const search = () => {
    setSearched(query);
    start(async () => {
      try {
        onResult(await findApps(query, country));
      } catch {
        onResult({ ok: false, error: 'noAnswer' });
      }
    });
  };

  return (
    <div className="space-y-5">
      <form
        role="search"
        className="flex flex-wrap gap-2.5"
        onSubmit={(e) => {
          e.preventDefault();
          if (query.trim()) search();
        }}
      >
        <label className="flex min-w-0 flex-[1_1_360px] items-center gap-2.5 rounded-full border border-line-strong bg-surface py-1.5 pr-1.5 pl-5 focus-within:border-accent focus-within:shadow-focus">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden className="shrink-0 text-muted"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
          <span className="sr-only">{t('fieldLabel')}</span>
          <input
            className="min-w-0 flex-1 bg-transparent py-2 text-body font-medium text-ink outline-none placeholder:font-normal placeholder:text-faint"
            name="q"
            // The label also wraps the search button; name the field itself.
            aria-label={t('fieldLabel')}
            value={query}
            onChange={(e) => onQuery(e.target.value)}
            placeholder={t('placeholder')}
            autoComplete="off"
            autoFocus
            maxLength={300}
          />
          <button className="shrink-0 rounded-full bg-accent px-5 py-2.5 text-control font-semibold text-on-accent hover:bg-accent-hover outline-none focus-visible:shadow-focus disabled:opacity-50" disabled={pending || !query.trim()}>{pending ? t('searching') : t('search')}</button>
        </label>
        <label className="flex items-center">
          <span className="sr-only">{t('country')}</span>
          <select className={fieldClass('md', 'w-auto! cursor-pointer rounded-full! py-3.5 text-control font-semibold')} value={country} onChange={(e) => onCountry(e.target.value)} name="country">
            {COUNTRIES.map((c) => <option key={c} value={c}>{countries(c)}</option>)}
          </select>
        </label>
      </form>

      <div aria-live="polite" className="space-y-3">
        {pending ? <p className="text-center text-control text-muted">{/\./.test(query) ? t('askingBoth') : t('asking')}</p> : null}
        {!pending && result && !result.ok ? <ErrorNote>{result.error === 'noAnswer' ? t('noAnswer') : t(`errors.${result.error}`)}</ErrorNote> : null}
        {!pending && result?.ok ? (
          <>
            {result.apps.length ? (
              <ul className={`${cardClass} divide-y divide-divider overflow-hidden`} aria-label={t('matches')}>
                {result.apps.map((app) => (
                  <li key={`${app.platform}:${app.storeId ?? app.bundleId}`}>
                    <button
                      type="button"
                      onClick={() => onPick(app, result.apps)}
                      className={`flex w-full items-center gap-4 px-5 py-4 text-left ${table.rowHover} outline-none focus-visible:bg-accent-wash focus-visible:shadow-selected-row`}
                    >
                      <StoreIcon app={app} size={52} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-body font-bold text-ink">{app.name}</span>
                        <span className="block truncate text-label text-muted">
                          {app.developer ? `${app.developer} · ` : ''}<span className="font-mono">{app.bundleId}</span>
                        </span>
                      </span>
                      <span className="flex shrink-0 flex-col items-end gap-1 text-right text-meta text-muted">
                        <Pill tone={app.platform === 'ios' ? 'info' : 'success'}>
                          {platformLabel(app.platform)}
                        </Pill>
                        {app.version ? <span className="font-mono">{app.version}</span> : null}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="rounded-card border border-dashed border-line-strong bg-surface px-5 py-6 text-center text-control text-muted">
                {t('nothingFound', { query: searched })}
              </p>
            )}
            {result.notes.map((n) => note(n)).map((n) => <p key={n} className={`${hintClass} text-center`}>{n}</p>)}
          </>
        ) : null}
      </div>
      <p className="text-center text-label text-muted">
        {t('notListed')} <button type="button" className={textLink} onClick={onSkip}>{t('skip')}</button>
      </p>
    </div>
  );
}
