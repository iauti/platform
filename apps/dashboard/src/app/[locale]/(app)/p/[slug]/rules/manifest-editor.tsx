'use client';
import { useEffect, useMemo, useState, useTransition } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from '@/i18n/navigation';
import { Button, Card, CardBody, ErrorNote, Notice, Pill, Textarea, CodeBlock, errorClass, hintClass, pillTab, quietAction, successClass, textLink } from '@/components/ui';
import { Picker } from '@/components/picker';
import { canonicalLocale, languageFlag, languageName, languageOptions } from '@/lib/locales';
import { dateTime } from '@/lib/format';
import { isLocale, isObj, localesIn, missingIn, problems, setKey, type Obj, type Problem } from '@/lib/manifest-form';
import { publishManifest, type PublishResult } from './actions';
import { ProjectContext } from './form/fields';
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
  const t = useTranslations('Rules.editor');
  const th = useTranslations('Rules.history');
  const tp = useTranslations('Rules.problems');
  const ui = useLocale();
  const say = (p: Problem) => tp(p.key, p.values as never);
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

  const context = useMemo(() => ({ id: project, slug }), [project, slug]);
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
    { key: 'platforms', label: t('tabs.platforms'), badge: platforms.length },
    { key: 'rules', label: t('tabs.rules'), badge: count('rules') },
    { key: 'notices', label: t('tabs.notices'), badge: count('notices') },
    { key: 'feedback', label: t('tabs.feedback') },
    { key: 'json', label: t('tabs.json') },
  ];

  return (
    <ProjectContext.Provider value={context}>
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
      <div className="min-w-0 space-y-4">
        {/* Sticky bar: tabs, language, publish. */}
        <div className="z-10 space-y-3 rounded-card border border-line bg-surface p-3 lg:sticky lg:top-0">
          <div className="flex flex-col gap-2 2xl:flex-row 2xl:items-center 2xl:justify-between">
            <nav aria-label={t('sections')} className="-mx-1 flex gap-1.5 overflow-x-auto px-1 py-0.5">
              {tabs.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => openTab(t.key)}
                  aria-pressed={tab === t.key}
                  className={pillTab(tab === t.key)}
                >
                  {t.label}
                  {t.badge ? <span className={`text-meta tabular-nums ${tab === t.key ? 'opacity-70' : 'text-muted'}`}>{t.badge}</span> : null}
                </button>
              ))}
            </nav>
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="mr-auto text-label text-muted 2xl:mr-0">{dirty ? t('unsaved') : t('live', { revision: String(live.revision) })}</span>
              <Button variant="secondary" disabled={!dirty} onClick={() => { reset(live.manifest, live.revision); setResult(null); }}>{t('discard')}</Button>
              <Button disabled={pending || blocked || !dirty} onClick={() => publish(base)}>
                {pending ? t('publishing') : t('publish', { revision: String(base + 1) })}
              </Button>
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
                <span>{t('conflictLive', { revision: String(result.conflict.revision), date: dateTime(result.conflict.updatedAt, ui) })}</span>
                <Button variant="secondary" size="sm" onClick={() => { setFollow(true); setResult(null); router.refresh(); }}>{t('loadTheirs')}</Button>
                <Button variant="danger" size="sm" onClick={() => { setBase(result.conflict!.revision); publish(result.conflict!.revision); }}>{t('publishOver')}</Button>
              </div>
            ) : null}
          </ErrorNote>
        ) : null}
        {result?.ok ? <Notice tone="success">{t('published', { revision: String(result.revision) })}</Notice> : null}
        {errors.length ? (
          <ErrorNote>
            <div className="font-bold">{t('fixBefore')}</div>
            <ul className="mt-1 list-disc pl-5">{errors.map((e) => <li key={JSON.stringify(e)}>{say(e)}</li>)}</ul>
          </ErrorNote>
        ) : null}
        {warnings.length ? <Notice tone="warn">{warnings.map((w) => <div key={JSON.stringify(w)}>{say(w)}</div>)}</Notice> : null}
        {base !== live.revision && !result ? (
          <Notice tone="warn">
            {t('onTop', { base: String(base), live: String(live.revision) })}{' '}
            <button type="button" className="font-semibold underline" onClick={() => reset(live.manifest, live.revision)}>{t('loadLive')}</button>
          </Notice>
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
          <Card title={t('jsonTitle')} actions={<span className={hintClass}>{t('jsonHint')}</span>}>
            <CardBody className="space-y-2">
              <Textarea
                mono
                size="sm"
                invalid={Boolean(json.error)}
                aria-label={t('jsonTitle')}
                value={json.text}
                spellCheck={false}
                rows={30}
                onChange={(e) => {
                  const text = e.target.value;
                  try {
                    const v = JSON.parse(text) as unknown;
                    if (!isObj(v)) throw new Error(t('jsonNotObject'));
                    if (v.schemaVersion !== 1) throw new Error(t('jsonSchema'));
                    setJson({ text, error: null });
                    update(v);
                  } catch (err) {
                    setJson({ text, error: (err as Error).message });
                  }
                }}
                className="block bg-surface-2 text-meta leading-5 focus:bg-surface"
              />
              <div className="flex flex-wrap justify-between gap-2">
                <span className={json.error ? errorClass : successClass}>{json.error ? t('jsonInvalid', { error: json.error }) : t('jsonValid')}</span>
                <span className={hintClass}>{t.rich('jsonFooter', { code: (c) => <code className="font-mono">{c}</code> })}</span>
              </div>
            </CardBody>
          </Card>
        ) : null}
      </div>

      <div className="grid gap-6 lg:grid-cols-2 xl:sticky xl:top-0 xl:max-h-screen xl:grid-cols-1 xl:content-start xl:overflow-y-auto">
        <Preview draft={draft} platforms={platforms} locales={locales} versions={versions} />
        <Card title={th('title')}>
          <ol className="max-h-[420px] divide-y divide-divider overflow-y-auto">
            {history.length === 0 ? <li className="px-6 py-8 text-center text-control text-muted">{th('empty')}</li> : null}
            {history.map((h) => (
              <li key={h.revision} className="px-5 py-3 sm:px-6">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 text-control font-bold text-ink">
                      {th('revision', { revision: String(h.revision) })}
                      {h.revision === live.revision ? <Pill tone="success" dot>{th('live')}</Pill> : null}
                    </div>
                    <div className="text-label text-muted">
                      {dateTime(h.published_at, ui)} · {h.published_by === userId ? th('you') : h.published_by ? (members[h.published_by] ?? h.published_by.slice(0, 8)) : th('unknown')}
                    </div>
                  </div>
                  <div className="flex gap-1">
                    <button type="button" className={quietAction} onClick={() => setViewing(viewing === h.revision ? null : h.revision)}>{viewing === h.revision ? th('hide') : th('view')}</button>
                    <button type="button" className={`${textLink} text-label`} onClick={() => { setDraft(asObj(h.manifest)); setJson(tab === 'json' ? { text: pretty(h.manifest), error: null } : null); setResult(null); }}>{th('load')}</button>
                  </div>
                </div>
                {viewing === h.revision ? <CodeBlock tone="light" className="mt-2 max-h-64 overflow-auto p-3!">{pretty(h.manifest)}</CodeBlock> : null}
              </li>
            ))}
          </ol>
        </Card>
      </div>
    </div>
    </ProjectContext.Provider>
  );
}

function LanguageBar({ locales, locale, missing, onPick, onAdd }: { locales: string[]; locale: string; missing: (l: string) => number; onPick: (l: string) => void; onAdd: (l: string) => void }) {
  const t = useTranslations('Rules.language');
  const ui = useLocale();
  const options = useMemo(() => languageOptions([], ui).filter((o) => !locales.includes(o.value)), [locales, ui]);
  return (
    <div className="flex flex-col gap-2.5 border-t border-divider pt-3 sm:flex-row sm:items-center">
      <span className="shrink-0 text-label font-semibold text-muted">{t('editing')}</span>
      <div className="-mx-1 flex min-w-0 flex-1 gap-1.5 overflow-x-auto px-1 pb-0.5">
        {locales.map((l) => {
          const gaps = missing(l);
          const flagIcon = languageFlag(l);
          return (
            <button
              key={l}
              type="button"
              onClick={() => onPick(l)}
              title={gaps ? t('missing', { count: gaps, language: languageName(l, ui) }) : languageName(l, ui)}
              aria-pressed={l === locale}
              className={pillTab(l === locale)}
            >
              {flagIcon ? <span>{flagIcon}</span> : null}
              <span>{languageName(l, ui)}</span>
              <span className="font-mono text-meta font-medium opacity-70">{l}{l === 'en' ? ` · ${t('fallback')}` : ''}</span>
              {gaps ? <span className="rounded-full bg-warn-bg px-1.5 text-meta font-bold text-warn-fg">{gaps}</span> : null}
            </button>
          );
        })}
      </div>
      <Picker
        className="w-full shrink-0 sm:w-56"
        value={undefined}
        options={options}
        placeholder={t('add')}
        custom={(t) => { const c = canonicalLocale(t); return c && isLocale(c) && !locales.includes(c) ? c : null; }}
        empty={t('addEmpty')}
        onChange={onAdd}
      />
    </div>
  );
}
