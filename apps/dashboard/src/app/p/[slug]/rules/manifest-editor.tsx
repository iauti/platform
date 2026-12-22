'use client';
import { useEffect, useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { button, buttonGhost, Card, ErrorNote, input } from '@/components/ui';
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
  seen: Record<string, string>;
}

type Tab = 'platforms' | 'rules' | 'notices' | 'feedback' | 'json';

const pretty = (v: unknown) => JSON.stringify(v, null, 2);
const asObj = (v: unknown): Obj => (isObj(v) ? v : { schemaVersion: 1 });
/** Key order is not meaning: compare as canonical JSON so reordering in the JSON tab is not "dirty". */
const canon = (v: unknown): string => JSON.stringify(v, (_k, x: unknown) => (isObj(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b))) : x));
/** Server-stamped on publish, so they never count as an edit. */
const strip = (m: Obj) => { const { manifestVersion: _v, publishedAt: _p, ...rest } = m; return rest; };

/** Common app languages offered in the "add language" menu. Any BCP 47 tag can be typed too. */
const SUGGESTED = ['de', 'fr', 'es', 'it', 'pt', 'nl', 'pl', 'ro', 'ru', 'uk', 'tr', 'ja', 'zh'];

export function ManifestEditor({ project, slug, live, history, userId, members, seen }: Props) {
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
    <div className="grid gap-6 xl:grid-cols-[1fr_320px]">
      <div className="min-w-0 space-y-4">
        {/* Sticky bar: tabs, language, publish. */}
        <div className="sticky top-0 z-10 -mx-1 space-y-2 rounded-lg border border-line bg-white/95 p-2 backdrop-blur">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <nav className="flex flex-wrap gap-1">
              {tabs.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => openTab(t.key)}
                  className={`rounded-md px-2.5 py-1.5 text-sm ${tab === t.key ? 'bg-gray-900 font-medium text-white' : 'text-gray-600 hover:bg-gray-100'}`}
                >
                  {t.label}
                  {t.badge ? <span className={`ml-1.5 text-xs ${tab === t.key ? 'text-gray-300' : 'text-gray-400'}`}>{t.badge}</span> : null}
                </button>
              ))}
            </nav>
            <div className="flex items-center gap-2">
              <span className="hidden text-xs text-gray-500 sm:inline">{dirty ? 'Unsaved changes' : `Live: revision ${live.revision}`}</span>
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
          <PlatformsSection platforms={isObj(draft.platforms) ? draft.platforms : {}} locale={locale} seen={seen} onChange={(p) => update({ ...draft, platforms: p })} />
        ) : null}
        {tab === 'rules' ? (
          <RulesSection rules={(Array.isArray(draft.rules) ? draft.rules : []).filter(isObj)} locale={locale} platforms={platforms} onChange={(r) => update(setKey(draft, 'rules', r))} />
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

      <div className="space-y-6">
        <Preview draft={draft} platforms={platforms} locales={locales} />
        <Card title="History">
          <ol className="max-h-[420px] divide-y divide-line overflow-y-auto">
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
  const [adding, setAdding] = useState(false);
  const [text, setText] = useState('');
  const add = (l: string) => { if (isLocale(l)) { onAdd(l); setAdding(false); setText(''); } };
  return (
    <div className="flex flex-wrap items-center gap-1.5 border-t border-line pt-2">
      <span className="mr-1 text-xs text-gray-500">Language</span>
      {locales.map((l) => {
        const gaps = missing(l);
        return (
          <button
            key={l}
            type="button"
            onClick={() => onPick(l)}
            title={gaps ? `${gaps} message${gaps === 1 ? '' : 's'} not translated` : undefined}
            className={`rounded-md border px-2 py-0.5 font-mono text-xs ${l === locale ? 'border-accent bg-accent-soft text-accent' : 'border-line text-gray-600 hover:bg-gray-50'}`}
          >
            {l}{l === 'en' ? ' (fallback)' : ''}
            {gaps ? <span className="ml-1 rounded-full bg-amber-100 px-1 text-[10px] text-amber-700">{gaps}</span> : null}
          </button>
        );
      })}
      {adding ? (
        <form className="flex items-center gap-1" onSubmit={(e) => { e.preventDefault(); add(text.trim()); }}>
          <input autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder="de or de-AT" list="locale-suggestions" className={`${input} w-28 py-0.5 font-mono text-xs`} />
          <datalist id="locale-suggestions">{SUGGESTED.filter((s) => !locales.includes(s)).map((s) => <option key={s} value={s} />)}</datalist>
          <button type="submit" className="text-xs text-accent" disabled={!isLocale(text.trim())}>Add</button>
          <button type="button" className="text-xs text-gray-400" onClick={() => setAdding(false)}>Cancel</button>
        </form>
      ) : (
        <button type="button" onClick={() => setAdding(true)} className="rounded-md border border-dashed border-line px-2 py-0.5 text-xs text-gray-500 hover:border-gray-400">+ Language</button>
      )}
      <span className="ml-auto hidden text-xs text-gray-400 md:inline">Apps pick the user&apos;s language, then its base (de-AT → de), then en.</span>
    </div>
  );
}
