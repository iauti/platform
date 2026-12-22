'use client';
import { useEffect, useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { button, buttonGhost, Card, ErrorNote } from '@/components/ui';
import { Picker } from '@/components/picker';
import { canonicalLocale, languageFlag, languageName, languageOptions } from '@/lib/locales';
import { dateTime } from '@/lib/format';
import { isLocale, isObj, localesIn, missingIn, problems, setKey, type Obj } from '@/lib/manifest-form';
import { publishManifest, type PublishResult } from './actions';
import { PlatformsSection } from './form/platforms';
import { Preview } from './form/preview';
import { NoticesSection, RulesSection } from './form/rules';
import { FeedbackSection, ReviewSection } from './form/settings';

interface HistoryItem { revision: number; published_at: string; published_by: string | null; manifest: unknown }

interface Props {
  project: string;
  slug: string;
  live: { manifest: unknown; revision: number; updated_at: string };
  history: HistoryItem[];
  userId: string;
  members: Record<string, string>;
  /** Versions seen in check-ins in the last 30 days, newest first, per platform. */
  versions: Record<string, string[]>;
}

type Tab = 'platforms' | 'rules' | 'notices' | 'feedback' | 'json';

const pretty = (v: unknown) => JSON.stringify(v, null, 2);
const asObj = (v: unknown): Obj => (isObj(v) ? v : { schemaVersion: 1 });
/** Key order is not meaning: compare as canonical JSON so reordering in the JSON tab is not "dirty". */
const canon = (v: unknown): string => JSON.stringify(v, (_k, x: unknown) => (isObj(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b))) : x));
/** Server-stamped on publish, so they never count as an edit. */
const strip = (m: Obj) => { const { manifestVersion: _v, publishedAt: _p, ...rest } = m; return rest; };


export function ManifestEditor({ project, slug, live, history, userId, members, versions }: Props) {
  const router = useRouter();
  const [draft, setDraft] = useState<Obj>(() => asObj(live.manifest));
  const [base, setBase] = useState(live.revision);
  const [tab, setTab] = useState<Tab>('platforms');
  const [locale, setLocale] = useState('en');
  const [extraLocales, setExtraLocales] = useState<string[]>([]);
  const [json, setJson] = useState<{ text: string; error: string | null } | null>(null);
  const [result, setResult] = useState<PublishResult | null>(null);
  const [pending, start] = useTransition();
  const [viewing, setViewing] = useState<number | null>(null);
  const [follow, setFollow] = useState(false);

  const locales = localesIn(draft, extraLocales);
  const seen = useMemo(() => Object.fromEntries(Object.entries(versions).flatMap(([p, l]) => (l[0] ? [[p, l[0]]] : []))), [versions]);
  const allVersions = useMemo(() => [...new Set(Object.values(versions).flat())], [versions]);
  const platforms = isObj(draft.platforms) ? Object.keys(draft.platforms) : [];
  const { errors, warnings } = useMemo(() => problems(draft), [draft]);
  const dirty = canon(strip(draft)) !== canon(strip(asObj(live.manifest))) || base !== live.revision;
  const blocked = Boolean(json?.error) || errors.length > 0;

  const update = (next: Obj) => { setDraft(next); if (result?.ok) setResult(null); };
  const reset = (m: unknown, revision: number) => { setDraft(asObj(m)); setBase(revision); setJson(null); };

  const publish = (expected: number) =>
    start(async () => {
      const r = await publishManifest({ project, slug, text: JSON.stringify(draft), expectedRevision: expected });
      setResult(r);
      if (r.ok) { setBase(r.revision); router.refresh(); }
    });

  // After our own publish (or "load live"), show what the server stored.
  const publishedRevision = result?.ok ? result.revision : null;
  useEffect(() => {
    if (follow || (publishedRevision !== null && publishedRevision === live.revision)) {
      reset(live.manifest, live.revision);
      setFollow(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live.revision]);

  const openTab = (t: Tab) => {
    if (t === 'json') setJson({ text: pretty(draft), error: null });
    else setJson(null);
    setTab(t);
  };

  const count = (k: 'rules' | 'notices') => (Array.isArray(draft[k]) ? (draft[k] as unknown[]).length : 0);
  const tabs: { key: Tab; label: string; badge?: number }[] = [
    { key: 'platforms', label: 'Platforms & stores', badge: platforms.length },
    { key: 'rules', label: 'Rules', badge: count('rules') },
    { key: 'notices', label: 'Notices', badge: count('notices') },
    { key: 'feedback', label: 'Feedback & reviews' },
    { key: 'json', label: 'JSON' },
  ];

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
      <div className="min-w-0 space-y-4">
        {/* Sticky bar: tabs, language, publish. */}
        <div className="z-10 space-y-2 rounded-lg border border-line bg-white/95 p-2 backdrop-blur lg:sticky lg:top-0">
          <div className="flex flex-col gap-2 2xl:flex-row 2xl:items-center 2xl:justify-between">
            <nav className="-mx-1 flex gap-1 overflow-x-auto px-1">
              {tabs.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => openTab(t.key)}
                  className={`shrink-0 rounded-md px-2.5 py-1.5 text-sm whitespace-nowrap ${tab === t.key ? 'bg-gray-900 font-medium text-white' : 'text-gray-600 hover:bg-gray-100'}`}
                >
                  {t.label}
                  {t.badge ? <span className={`ml-1.5 text-xs ${tab === t.key ? 'text-gray-300' : 'text-gray-400'}`}>{t.badge}</span> : null}
                </button>
              ))}
            </nav>
            <div className="flex items-center gap-2">
              <span className="mr-auto text-xs text-gray-500 2xl:mr-0">{dirty ? 'Unsaved changes' : `Live: revision ${live.revision}`}</span>
              <button type="button" className={buttonGhost} disabled={!dirty} onClick={() => { reset(live.manifest, live.revision); setResult(null); }}>Discard</button>
              <button type="button" className={button} disabled={pending || blocked || !dirty} onClick={() => publish(base)}>
                {pending ? 'Publishing…' : `Publish revision ${base + 1}`}
              </button>
            </div>
          </div>
          {tab !== 'json' && tab !== 'feedback' ? (
            <LanguageBar
              locales={locales}
              locale={locale}
              missing={(l) => missingIn(draft, l)}
              onPick={setLocale}
              onAdd={(l) => { setExtraLocales((x) => [...new Set([...x, l])]); setLocale(l); }}
            />
          ) : null}
        </div>

        {result && !result.ok ? (
          <ErrorNote>
            <div>{result.error}</div>
            {result.conflict ? (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <span>Live is now revision {result.conflict.revision} ({dateTime(result.conflict.updatedAt)}).</span>
                <button type="button" className={buttonGhost} onClick={() => { setFollow(true); setResult(null); router.refresh(); }}>Load it (drops my edits)</button>
                <button type="button" className={buttonGhost} onClick={() => { setBase(result.conflict!.revision); publish(result.conflict!.revision); }}>Publish mine over it</button>
              </div>
            ) : null}
          </ErrorNote>
        ) : null}
        {result?.ok ? <div className="rounded-md bg-emerald-50 px-3 py-2 text-emerald-700">Published revision {result.revision}. Apps pick it up on their next launch (cached up to a minute).</div> : null}
        {errors.length ? (
          <ErrorNote>
            <div className="font-medium">Fix before publishing:</div>
            <ul className="mt-1 list-disc pl-5">{errors.map((e) => <li key={e}>{e}</li>)}</ul>
          </ErrorNote>
        ) : null}
        {warnings.length ? <div className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">{warnings.map((w) => <div key={w}>{w}</div>)}</div> : null}
        {base !== live.revision && !result ? (
          <div className="rounded-md bg-amber-50 px-3 py-2 text-amber-800">
            Editing on top of revision {base}; live is {live.revision}.{' '}
            <button type="button" className="underline" onClick={() => reset(live.manifest, live.revision)}>Load live</button>
          </div>
        ) : null}

        {tab === 'platforms' ? (
          <PlatformsSection platforms={isObj(draft.platforms) ? draft.platforms : {}} locale={locale} seen={seen} versions={versions} onChange={(p) => update({ ...draft, platforms: p })} />
        ) : null}
        {tab === 'rules' ? (
          <RulesSection rules={(Array.isArray(draft.rules) ? draft.rules : []).filter(isObj)} locale={locale} platforms={platforms} versions={allVersions} onChange={(r) => update(setKey(draft, 'rules', r))} />
        ) : null}
        {tab === 'notices' ? (
          <NoticesSection notices={(Array.isArray(draft.notices) ? draft.notices : []).filter(isObj)} locale={locale} platforms={platforms} onChange={(n) => update(setKey(draft, 'notices', n))} />
        ) : null}
        {tab === 'feedback' ? (
          <div className="space-y-4">
            <FeedbackSection value={isObj(draft.feedback) ? draft.feedback : {}} platforms={platforms} onChange={(f) => update(setKey(draft, 'feedback', f))} />
            <ReviewSection value={isObj(draft.review) ? draft.review : {}} platforms={platforms} onChange={(r) => update(setKey(draft, 'review', r))} />
          </div>
        ) : null}
        {tab === 'json' && json ? (
          <Card title="Manifest JSON" actions={<span className="text-xs text-gray-400">Everything the form edits, plus anything it does not know.</span>}>
            <div className="space-y-2 p-4">
              <textarea
                value={json.text}
                spellCheck={false}
                rows={30}
                onChange={(e) => {
                  const text = e.target.value;
                  try {
                    const v = JSON.parse(text) as unknown;
                    if (!isObj(v)) throw new Error('Must be a JSON object.');
                    if (v.schemaVersion !== 1) throw new Error('schemaVersion must be 1.');
                    setJson({ text, error: null });
                    update(v);
                  } catch (err) {
                    setJson({ text, error: (err as Error).message });
                  }
                }}
                className={`block w-full resize-y rounded-md border bg-gray-50 px-3 py-2 font-mono text-xs leading-5 outline-none focus:bg-white focus:ring-2 ${json.error ? 'border-red-300 focus:ring-red-200' : 'border-line focus:border-accent focus:ring-accent/20'}`}
              />
              <div className="flex justify-between text-xs">
                <span className={json.error ? 'text-red-600' : 'text-emerald-700'}>{json.error ? `Invalid: ${json.error}` : 'Valid'}</span>
                <span className="text-gray-400">manifestVersion and publishedAt are set when you publish; app is always the project slug.</span>
              </div>
            </div>
          </Card>
        ) : null}
      </div>

      <div className="grid gap-6 lg:grid-cols-2 xl:sticky xl:top-0 xl:max-h-screen xl:grid-cols-1 xl:content-start xl:overflow-y-auto">
        <Preview draft={draft} platforms={platforms} locales={locales} versions={versions} />
        <Card title="History">
          <ol className="max-h-[420px] divide-y divide-line overflow-y-auto">
            {history.length === 0 ? <li className="px-4 py-6 text-center text-gray-500">Nothing published from the dashboard yet.</li> : null}
            {history.map((h) => (
              <li key={h.revision} className="px-4 py-2">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="font-medium">
                      Revision {h.revision}
                      {h.revision === live.revision ? <span className="ml-2 rounded bg-emerald-50 px-1.5 text-xs text-emerald-700">live</span> : null}
                    </div>
                    <div className="text-xs text-gray-500">
                      {dateTime(h.published_at)} · {h.published_by === userId ? 'you' : h.published_by ? (members[h.published_by] ?? h.published_by.slice(0, 8)) : 'unknown'}
                    </div>
                  </div>
                  <div className="flex gap-1">
                    <button type="button" className="text-xs text-gray-500 hover:text-gray-900" onClick={() => setViewing(viewing === h.revision ? null : h.revision)}>{viewing === h.revision ? 'Hide' : 'View'}</button>
                    <button type="button" className="text-xs text-accent" onClick={() => { setDraft(asObj(h.manifest)); setJson(tab === 'json' ? { text: pretty(h.manifest), error: null } : null); setResult(null); }}>Load</button>
                  </div>
                </div>
                {viewing === h.revision ? <pre className="mt-2 max-h-64 overflow-auto rounded bg-gray-50 p-2 font-mono text-[11px]">{pretty(h.manifest)}</pre> : null}
              </li>
            ))}
          </ol>
        </Card>
      </div>
    </div>
  );
}

function LanguageBar({ locales, locale, missing, onPick, onAdd }: { locales: string[]; locale: string; missing: (l: string) => number; onPick: (l: string) => void; onAdd: (l: string) => void }) {
  const options = useMemo(() => languageOptions().filter((o) => !locales.includes(o.value)), [locales]);
  return (
    <div className="flex flex-col gap-2 border-t border-line pt-2 sm:flex-row sm:items-center">
      <span className="shrink-0 text-xs text-gray-500">Editing language</span>
      <div className="-mx-1 flex min-w-0 flex-1 gap-1.5 overflow-x-auto px-1 pb-0.5">
        {locales.map((l) => {
          const gaps = missing(l);
          const flagIcon = languageFlag(l);
          return (
            <button
              key={l}
              type="button"
              onClick={() => onPick(l)}
              title={gaps ? `${gaps} message${gaps === 1 ? '' : 's'} not translated into ${languageName(l)}` : languageName(l)}
              className={`flex shrink-0 items-center gap-1.5 rounded-md border px-2 py-1 text-xs whitespace-nowrap ${l === locale ? 'border-accent bg-accent-soft text-accent' : 'border-line text-gray-700 hover:bg-gray-50'}`}
            >
              {flagIcon ? <span>{flagIcon}</span> : null}
              <span className="font-medium">{languageName(l)}</span>
              <span className="font-mono text-[10px] opacity-60">{l}{l === 'en' ? ' · fallback' : ''}</span>
              {gaps ? <span className="rounded-full bg-amber-100 px-1.5 text-[10px] font-semibold text-amber-700">{gaps}</span> : null}
            </button>
          );
        })}
      </div>
      <Picker
        className="w-full shrink-0 sm:w-56"
        value={undefined}
        options={options}
        placeholder="+ Add language…"
        custom={(t) => { const c = canonicalLocale(t); return c && isLocale(c) && !locales.includes(c) ? c : null; }}
        empty="Type a language tag, e.g. de-AT"
        onChange={onAdd}
      />
    </div>
  );
}
