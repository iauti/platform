'use client';
import { useState, useTransition } from 'react';
import { button, buttonGhost, ErrorNote, input } from '@/components/ui';
import type { FindResult, StoreApp } from '@/lib/stores';
import { findApps } from './actions';

export const COUNTRIES = [
  ['us', 'United States'], ['gb', 'United Kingdom'], ['de', 'Germany'], ['at', 'Austria'], ['ch', 'Switzerland'],
  ['fr', 'France'], ['it', 'Italy'], ['es', 'Spain'], ['nl', 'Netherlands'], ['pl', 'Poland'], ['ro', 'Romania'],
  ['md', 'Moldova'], ['ua', 'Ukraine'], ['ca', 'Canada'], ['au', 'Australia'], ['jp', 'Japan'], ['br', 'Brazil'], ['in', 'India'],
] as const;

export function StoreIcon({ app, size = 40 }: { app: Pick<StoreApp, 'icon' | 'name'>; size?: number }) {
  return app.icon ? (
    // Loaded straight from Apple's / Google's CDN; no referrer so they do not learn the dashboard URL.
    <img src={app.icon} alt="" width={size} height={size} referrerPolicy="no-referrer" loading="lazy" className="shrink-0 rounded-[22%] border border-line bg-gray-50" />
  ) : (
    <span aria-hidden style={{ width: size, height: size }} className="flex shrink-0 items-center justify-center rounded-[22%] border border-line bg-gray-50 text-sm font-semibold text-gray-400">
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
  const [pending, start] = useTransition();
  const [searched, setSearched] = useState(query);
  const search = () => {
    setSearched(query);
    start(async () => {
      try {
        onResult(await findApps(query, country));
      } catch {
        onResult({ ok: false, error: 'The search did not answer. Try again, or enter the details by hand.' });
      }
    });
  };

  return (
    <div className="space-y-4">
      <form
        role="search"
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (query.trim()) search();
        }}
      >
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-gray-600">App name, store link or bundle id</span>
          <input
            className={input}
            name="q"
            value={query}
            onChange={(e) => onQuery(e.target.value)}
            placeholder="Suitcase · https://apps.apple.com/app/id… · com.example.app"
            autoComplete="off"
            autoFocus
            maxLength={300}
          />
        </label>
        <div className="flex flex-wrap items-end gap-2">
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-gray-600">App Store country</span>
            <select className={`${input} w-auto!`} value={country} onChange={(e) => onCountry(e.target.value)} name="country">
              {COUNTRIES.map(([c, label]) => <option key={c} value={c}>{label}</option>)}
            </select>
          </label>
          <button className={button} disabled={pending || !query.trim()}>{pending ? 'Searching…' : 'Search stores'}</button>
          <button type="button" className={buttonGhost} onClick={onSkip}>Skip, enter by hand</button>
        </div>
      </form>

      <div aria-live="polite" className="space-y-3">
        {pending ? <p className="text-sm text-gray-500">Asking the App Store{/\./.test(query) ? ' and Google Play' : ''}…</p> : null}
        {!pending && result && !result.ok ? <ErrorNote>{result.error}</ErrorNote> : null}
        {!pending && result?.ok ? (
          <>
            {result.apps.length ? (
              <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line" aria-label="Matches">
                {result.apps.map((app) => (
                  <li key={`${app.platform}:${app.storeId ?? app.bundleId}`}>
                    <button
                      type="button"
                      onClick={() => onPick(app, result.apps)}
                      className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-gray-50 focus-visible:bg-accent-soft focus-visible:outline-none"
                    >
                      <StoreIcon app={app} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium text-gray-900">{app.name}</span>
                        <span className="block truncate text-xs text-gray-500">
                          {app.developer ? `${app.developer} · ` : ''}<span className="font-mono">{app.bundleId}</span>
                        </span>
                      </span>
                      <span className="shrink-0 text-right text-xs text-gray-500">
                        <span className={`inline-flex items-center rounded px-1.5 py-0.5 font-medium ${app.platform === 'ios' ? 'bg-sky-50 text-sky-700' : 'bg-emerald-50 text-emerald-700'}`}>
                          {platformLabel(app.platform)}
                        </span>
                        {app.version ? <span className="mt-0.5 block font-mono">{app.version}</span> : null}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="rounded-md border border-dashed border-line bg-white px-3 py-4 text-center text-sm text-gray-500">
                Nothing found for “{searched}”. New apps that are not live yet are not in the stores: enter it by hand.
              </p>
            )}
            {result.notes.map((n) => <p key={n} className="text-xs text-gray-500">{n}</p>)}
          </>
        ) : null}
      </div>
    </div>
  );
}
