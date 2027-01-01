'use client';
import { useId, useMemo } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { fieldClass, hintClass, insetClass, quietAction, textLink } from '@/components/ui';
import { MultiPicker, type PickerOption } from '@/components/picker';
import { countryOptions, sourceOptions } from '@/lib/locales';
import { isObj, KNOWN_PLATFORMS, platformName, RANGE_OP_SYMBOL, RANGE_OPS, setKey, type Obj } from '@/lib/manifest-form';
import { ListInput, NumberInput, TextInput } from './fields';

/** Spec §3 condition keys, in the order the form offers them (named in `Rules.conditions.kinds`). */
const KINDS = ['platform', 'version', 'build', 'os', 'rollout', 'region', 'installSource', 'window', 'facts', 'installAllowlist'] as const;

const DEFAULTS: Record<string, unknown> = {
  platform: [],
  version: { lt: '' },
  build: { lt: undefined },
  os: { lt: '' },
  rollout: 10,
  region: [],
  installSource: [],
  window: {},
  facts: [{ fact: '', eq: '' }],
  installAllowlist: [],
};

interface Props {
  value: unknown;
  onChange: (v: Obj | undefined) => void;
  platforms: string[];
  /** Versions seen in check-ins, offered as suggestions. */
  versions?: string[];
}

export function ConditionEditor({ value, onChange, platforms, versions = [] }: Props) {
  const t = useTranslations('Rules.conditions');
  const when: Obj = isObj(value) ? value : {};
  const set = (k: string, v: unknown) => {
    const next = setKey(when, k, v);
    onChange(Object.keys(next).length ? next : undefined);
  };
  const active = KINDS.filter((k) => k in when);
  const free = KINDS.filter((k) => !(k in when));
  const remove = (k: string) => {
    const next = { ...when };
    delete next[k];
    onChange(Object.keys(next).length ? next : undefined);
  };

  return (
    <div className="space-y-2">
      {active.length === 0 ? <div className={hintClass}>{t('everyone')}</div> : null}
      {active.map((k) => (
        <div key={k} className={`${insetClass} relative flex flex-col gap-2 p-3 pr-10 sm:flex-row sm:items-start sm:gap-3`}>
          <div className="shrink-0 text-label font-semibold text-body-2 sm:w-32 sm:pt-2">{t(`kinds.${k}`)}</div>
          <div className="min-w-0 flex-1">
            <Row kind={k} value={when[k]} onChange={(v) => set(k, v)} platforms={platforms} versions={versions} />
          </div>
          <button type="button" onClick={() => remove(k)} className={`${quietAction} absolute top-2 right-2`} aria-label={t('removeKind', { kind: t(`kinds.${k}`) })}>✕</button>
        </div>
      ))}
      {free.length ? (
        <select
          value=""
          onChange={(e) => { if (e.target.value) onChange({ ...when, [e.target.value]: DEFAULTS[e.target.value] }); }}
          aria-label={t('add')}
          className="cursor-pointer rounded-full border border-dashed border-accent-line bg-surface px-3.5 py-1.5 text-label font-semibold text-accent-text outline-none hover:bg-accent-wash focus-visible:shadow-focus"
        >
          <option value="">{t('addPlaceholder')}</option>
          {free.map((k) => <option key={k} value={k}>{t(`kinds.${k}`)}</option>)}
        </select>
      ) : null}
    </div>
  );
}

function Row({ kind, value, onChange, platforms, versions }: { kind: string; value: unknown; onChange: (v: unknown) => void; platforms: string[]; versions: string[] }) {
  const t = useTranslations('Rules.conditions');
  const ts = useTranslations('Rules.sources');
  const locale = useLocale();
  const countries = useMemo(() => countryOptions(locale), [locale]);
  const sources = useMemo(() => sourceOptions((s) => ts(s)), [ts]);
  switch (kind) {
    case 'platform': {
      const list = typeof value === 'string' ? [value] : Array.isArray(value) ? value.map(String) : [];
      const keys = [...new Set([...platforms, ...KNOWN_PLATFORMS.map((p) => p.key), ...list])];
      const options: PickerOption[] = keys.map((p) => ({ value: p, label: platformName(p), hint: platforms.includes(p) ? undefined : t('notSetUp') }));
      return (
        <MultiPicker
          value={list}
          options={options}
          placeholder={t('pickPlatforms')}
          custom={(t) => (/^[a-z][a-z0-9-]{1,30}$/.test(t.toLowerCase()) ? t.toLowerCase() : null)}
          // One platform is written as a string, like the spec examples.
          onChange={(next) => onChange(next.length === 1 ? next[0] : next)}
        />
      );
    }
    case 'version':
    case 'os':
      return <RangeEditor value={value} onChange={onChange} numeric={false} placeholder={kind === 'os' ? '17.0' : '1.4.2'} suggestions={kind === 'version' ? versions : []} />;
    case 'build':
      return <RangeEditor value={value} onChange={onChange} numeric placeholder="41" />;
    case 'rollout':
      return (
        <div className="flex items-center gap-2">
          <div className="w-28 shrink-0"><NumberInput size="sm" value={typeof value === 'number' ? value : undefined} min={0} max={100} step={0.5} onChange={(v) => onChange(v ?? 0)} /></div>
          <span className={hintClass}>{t('rolloutHint')}</span>
        </div>
      );
    case 'region':
      return (
        <MultiPicker
          value={Array.isArray(value) ? value.map((x) => String(x).toUpperCase()) : []}
          options={countries}
          placeholder={t('searchCountries')}
          onChange={onChange}
        />
      );
    case 'installSource':
      return <MultiPicker value={Array.isArray(value) ? value.map(String) : []}  options={sources} placeholder={t('pickSources')} onChange={onChange} />;
    case 'window': {
      const w = isObj(value) ? value : {};
      return (
        <div className="flex flex-wrap items-center gap-2 text-label text-muted">
          {t('from')} <DateTime value={w.from} onChange={(v) => onChange(setKey(w, 'from', v))} />
          {t('until')} <DateTime value={w.until} onChange={(v) => onChange(setKey(w, 'until', v))} />
          <span>{t('localTime')}</span>
        </div>
      );
    }
    case 'facts':
      return <FactsEditor value={value} onChange={onChange} />;
    case 'installAllowlist':
      return (
        <div>
          <ListInput size="sm" value={Array.isArray(value) ? value.map(String) : []} onChange={onChange} placeholder={t('allowlistPlaceholder')} />
          <div className={`${hintClass} mt-1.5`}>{t.rich('allowlistHint', { code: (c) => <code className="font-mono">{c}</code> })}</div>
        </div>
      );
    default:
      return <code className="font-mono text-meta">{JSON.stringify(value)}</code>;
  }
}

/** { lt: "0.2.0", gte: "0.1.0" } as rows of operator + value. */
function RangeEditor({ value, onChange, numeric, placeholder, suggestions = [] }: { value: unknown; onChange: (v: unknown) => void; numeric: boolean; placeholder: string; suggestions?: string[] }) {
  const t = useTranslations('Rules.conditions');
  const listId = useId();
  const r: Obj = isObj(value) ? value : {};
  const entries = Object.entries(r);
  const parse = (s: string) => (numeric ? (s === '' ? undefined : Number(s)) : s);
  const write = (list: [string, unknown][]) => onChange(Object.fromEntries(list));
  const free = RANGE_OPS.filter((op) => !(op in r));
  return (
    <div className="space-y-1.5">
      {entries.map(([op, v], i) => (
        <div key={op} className="flex items-center gap-2">
          {suggestions.length ? <datalist id={listId}>{suggestions.map((x) => <option key={x} value={x} />)}</datalist> : null}
          <select
            value={op}
            onChange={(e) => write(entries.map(([k, x], j) => (j === i ? [e.target.value, e.target.value === 'in' ? [] : Array.isArray(x) ? '' : x] : [k, x])))}
            aria-label={t('comparison')}
            className={fieldClass('sm', 'w-28! shrink-0 cursor-pointer')}
          >
            {[op, ...free].map((o) => <option key={o} value={o}>{o === 'in' ? t('oneOf') : RANGE_OP_SYMBOL[o] ?? o}</option>)}
          </select>
          {op === 'in' ? (
            <ListInput
              size="sm"
              value={Array.isArray(v) ? v.map(String) : []}
              placeholder={`${placeholder}, …`}
              onChange={(list) => write(entries.map(([k, x], j) => (j === i ? [k, numeric ? list.map(Number) : list] : [k, x])))}
            />
          ) : (
            <TextInput
              mono
              size="sm"
              list={suggestions.length ? listId : undefined}
              value={v === undefined ? '' : String(v)}
              placeholder={placeholder}
              onChange={(s) => write(entries.map(([k, x], j) => (j === i ? [k, parse(s)] : [k, x])))}
            />
          )}
          {entries.length > 1 ? (
            <button type="button" aria-label={t('remove')} className={quietAction} onClick={() => write(entries.filter((_, j) => j !== i))}>✕</button>
          ) : null}
        </div>
      ))}
      {free.length && entries.length < 2 ? (
        <button type="button" className={`${textLink} text-label`} onClick={() => write([...entries, [free[0]!, free[0] === 'in' ? [] : numeric ? undefined : '']])}>{t('and')}</button>
      ) : null}
    </div>
  );
}

const FACT_OPS = ['eq', 'ne', 'in', 'lt', 'lte', 'gt', 'gte', 'exists'] as const;

/** "true" → true, "3" → 3, "null" → null, anything else stays text. */
const parseValue = (s: string): unknown => {
  const t = s.trim();
  if (t === 'true') return true;
  if (t === 'false') return false;
  if (t === 'null') return null;
  if (t !== '' && !Number.isNaN(Number(t))) return Number(t);
  return s;
};

function FactsEditor({ value, onChange }: { value: unknown; onChange: (v: unknown) => void }) {
  const t = useTranslations('Rules.conditions');
  const label = (o: string) => (o === 'in' ? t('oneOf') : o === 'exists' ? t('isSet') : RANGE_OP_SYMBOL[o] ?? o);
  const list = (Array.isArray(value) ? value : []).filter(isObj);
  const write = (next: Obj[]) => onChange(next);
  return (
    <div className="space-y-1.5">
      {list.map((f, i) => {
        const op = Object.keys(f).find((k) => k !== 'fact') ?? 'eq';
        const v = f[op];
        const update = (patch: Obj) => write(list.map((x, j) => (j === i ? patch : x)));
        return (
          <div key={i} className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="shrink-0 sm:w-36"><TextInput mono size="sm" value={String(f.fact ?? '')} placeholder="plan" onChange={(s) => update({ ...f, fact: s })} /></div>
            <select
              value={op}
              onChange={(e) => update({ fact: f.fact, [e.target.value]: e.target.value === 'exists' ? true : e.target.value === 'in' ? [] : '' })}
              aria-label={t('comparison')}
              className={fieldClass('sm', 'w-28! shrink-0 cursor-pointer')}
            >
              {FACT_OPS.map((o) => <option key={o} value={o}>{label(o)}</option>)}
            </select>
            {op === 'exists' ? (
              <select value={String(v)} onChange={(e) => update({ fact: f.fact, exists: e.target.value === 'true' })} aria-label={t('isSet')} className={fieldClass('sm', 'w-28! shrink-0 cursor-pointer')}>
                <option value="true">{t('yes')}</option>
                <option value="false">{t('no')}</option>
              </select>
            ) : op === 'in' ? (
              <ListInput size="sm" value={Array.isArray(v) ? v.map(String) : []} placeholder="pro, team" onChange={(l) => update({ fact: f.fact, in: l.map(parseValue) })} />
            ) : (
              <TextInput mono size="sm" value={v === undefined ? '' : typeof v === 'string' ? v : JSON.stringify(v)} placeholder="pro" onChange={(s) => update({ fact: f.fact, [op]: ['lt', 'lte', 'gt', 'gte'].includes(op) ? Number(s) : parseValue(s) })} />
            )}
            <button type="button" aria-label={t('remove')} className={quietAction} onClick={() => write(list.filter((_, j) => j !== i))}>✕</button>
          </div>
        );
      })}
      <button type="button" className={`${textLink} text-label`} onClick={() => write([...list, { fact: '', eq: '' }])}>{t('and')}</button>
      <div className={hintClass}>{t('factsHint')}</div>
    </div>
  );
}

/** ISO 8601 UTC in the manifest, the browser's local time in the input. */
function DateTime({ value, onChange }: { value: unknown; onChange: (v: string | undefined) => void }) {
  const local = (() => {
    if (typeof value !== 'string' || !value) return '';
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return '';
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  })();
  return (
    <input
      type="datetime-local"
      value={local}
      onChange={(e) => onChange(e.target.value ? new Date(e.target.value).toISOString().replace(/\.\d{3}Z$/, 'Z') : undefined)}
      className={fieldClass('sm', 'w-auto! shrink-0')}
    />
  );
}

