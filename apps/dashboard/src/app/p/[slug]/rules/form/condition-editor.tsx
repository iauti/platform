'use client';
import { useId } from 'react';
import { fieldClass, hintClass, insetClass, quietAction, textLink } from '@/components/ui';
import { MultiPicker, type PickerOption } from '@/components/picker';
import { countryOptions, sourceOptions } from '@/lib/locales';
import { isObj, KNOWN_PLATFORMS, platformName, RANGE_OP_LABEL, RANGE_OPS, setKey, type Obj } from '@/lib/manifest-form';
import { ListInput, NumberInput, TextInput } from './fields';

/** Spec §3 condition keys, in the order the form offers them. */
const KINDS = [
  { key: 'platform', label: 'Platform' },
  { key: 'version', label: 'App version' },
  { key: 'build', label: 'Build number' },
  { key: 'os', label: 'OS version' },
  { key: 'rollout', label: 'Rollout %' },
  { key: 'region', label: 'Country' },
  { key: 'installSource', label: 'Installed from' },
  { key: 'window', label: 'Date range' },
  { key: 'facts', label: 'App value (fact)' },
  { key: 'installAllowlist', label: 'Specific installs' },
] as const;

const COUNTRIES = countryOptions();
const SOURCES = sourceOptions();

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
  const when: Obj = isObj(value) ? value : {};
  const set = (k: string, v: unknown) => {
    const next = setKey(when, k, v);
    onChange(Object.keys(next).length ? next : undefined);
  };
  const active = KINDS.filter((k) => k.key in when);
  const free = KINDS.filter((k) => !(k.key in when));
  const remove = (k: string) => {
    const next = { ...when };
    delete next[k];
    onChange(Object.keys(next).length ? next : undefined);
  };

  return (
    <div className="space-y-2">
      {active.length === 0 ? <div className={hintClass}>Applies to everyone. Add a condition to narrow it down; all conditions must match.</div> : null}
      {active.map((k) => (
        <div key={k.key} className={`${insetClass} relative flex flex-col gap-2 p-3 pr-10 sm:flex-row sm:items-start sm:gap-3`}>
          <div className="shrink-0 text-label font-semibold text-body-2 sm:w-32 sm:pt-2">{k.label}</div>
          <div className="min-w-0 flex-1">
            <Row kind={k.key} value={when[k.key]} onChange={(v) => set(k.key, v)} platforms={platforms} versions={versions} />
          </div>
          <button type="button" onClick={() => remove(k.key)} className={`${quietAction} absolute top-2 right-2`} aria-label={`Remove ${k.label}`}>✕</button>
        </div>
      ))}
      {free.length ? (
        <select
          value=""
          onChange={(e) => { if (e.target.value) onChange({ ...when, [e.target.value]: DEFAULTS[e.target.value] }); }}
          aria-label="Add condition"
          className="cursor-pointer rounded-full border border-dashed border-accent-line bg-surface px-3.5 py-1.5 text-label font-semibold text-accent-text outline-none hover:bg-accent-wash focus-visible:shadow-focus"
        >
          <option value="">+ Add condition…</option>
          {free.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}
        </select>
      ) : null}
    </div>
  );
}

function Row({ kind, value, onChange, platforms, versions }: { kind: string; value: unknown; onChange: (v: unknown) => void; platforms: string[]; versions: string[] }) {
  switch (kind) {
    case 'platform': {
      const list = typeof value === 'string' ? [value] : Array.isArray(value) ? value.map(String) : [];
      const keys = [...new Set([...platforms, ...KNOWN_PLATFORMS.map((p) => p.key), ...list])];
      const options: PickerOption[] = keys.map((p) => ({ value: p, label: platformName(p), hint: platforms.includes(p) ? undefined : 'not set up' }));
      return (
        <MultiPicker
          value={list}
          options={options}
          placeholder="Pick platforms…"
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
          <span className={hintClass}>% of installs, picked at random but stable per install</span>
        </div>
      );
    case 'region':
      return (
        <MultiPicker
          value={Array.isArray(value) ? value.map((x) => String(x).toUpperCase()) : []}
          options={COUNTRIES}
          placeholder="Search countries…"
          onChange={onChange}
        />
      );
    case 'installSource':
      return <MultiPicker value={Array.isArray(value) ? value.map(String) : []} options={SOURCES} placeholder="Pick install sources…" onChange={onChange} />;
    case 'window': {
      const w = isObj(value) ? value : {};
      return (
        <div className="flex flex-wrap items-center gap-2 text-label text-muted">
          from <DateTime value={w.from} onChange={(v) => onChange(setKey(w, 'from', v))} />
          until <DateTime value={w.until} onChange={(v) => onChange(setKey(w, 'until', v))} />
          <span>(your local time; stored in UTC)</span>
        </div>
      );
    }
    case 'facts':
      return <FactsEditor value={value} onChange={onChange} />;
    case 'installAllowlist':
      return (
        <div>
          <ListInput size="sm" value={Array.isArray(value) ? value.map(String) : []} onChange={onChange} placeholder="SHA-256 of install ids" />
          <div className={`${hintClass} mt-1.5`}>Lowercase hex SHA-256 of the install id (the SDK&apos;s installHash). Use it to test on your own phone.</div>
        </div>
      );
    default:
      return <code className="font-mono text-meta">{JSON.stringify(value)}</code>;
  }
}

/** { lt: "0.2.0", gte: "0.1.0" } as rows of operator + value. */
function RangeEditor({ value, onChange, numeric, placeholder, suggestions = [] }: { value: unknown; onChange: (v: unknown) => void; numeric: boolean; placeholder: string; suggestions?: string[] }) {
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
            aria-label="Comparison"
            className={fieldClass('sm', 'w-28! shrink-0 cursor-pointer')}
          >
            {[op, ...free].map((o) => <option key={o} value={o}>{RANGE_OP_LABEL[o]}</option>)}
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
            <button type="button" aria-label="Remove" className={quietAction} onClick={() => write(entries.filter((_, j) => j !== i))}>✕</button>
          ) : null}
        </div>
      ))}
      {free.length && entries.length < 2 ? (
        <button type="button" className={`${textLink} text-label`} onClick={() => write([...entries, [free[0]!, free[0] === 'in' ? [] : numeric ? undefined : '']])}>+ and</button>
      ) : null}
    </div>
  );
}

const FACT_OPS = ['eq', 'ne', 'in', 'lt', 'lte', 'gt', 'gte', 'exists'] as const;
const FACT_LABEL: Record<string, string> = { ...RANGE_OP_LABEL, exists: 'is set' };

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
              aria-label="Comparison"
              className={fieldClass('sm', 'w-28! shrink-0 cursor-pointer')}
            >
              {FACT_OPS.map((o) => <option key={o} value={o}>{FACT_LABEL[o]}</option>)}
            </select>
            {op === 'exists' ? (
              <select value={String(v)} onChange={(e) => update({ fact: f.fact, exists: e.target.value === 'true' })} aria-label="Is set" className={fieldClass('sm', 'w-28! shrink-0 cursor-pointer')}>
                <option value="true">yes</option>
                <option value="false">no</option>
              </select>
            ) : op === 'in' ? (
              <ListInput size="sm" value={Array.isArray(v) ? v.map(String) : []} placeholder="pro, team" onChange={(l) => update({ fact: f.fact, in: l.map(parseValue) })} />
            ) : (
              <TextInput mono size="sm" value={v === undefined ? '' : typeof v === 'string' ? v : JSON.stringify(v)} placeholder="pro" onChange={(s) => update({ fact: f.fact, [op]: ['lt', 'lte', 'gt', 'gte'].includes(op) ? Number(s) : parseValue(s) })} />
            )}
            <button type="button" aria-label="Remove" className={quietAction} onClick={() => write(list.filter((_, j) => j !== i))}>✕</button>
          </div>
        );
      })}
      <button type="button" className={`${textLink} text-label`} onClick={() => write([...list, { fact: '', eq: '' }])}>+ and</button>
      <div className={hintClass}>Facts are values your app passes to the SDK, such as the plan or a feature flag.</div>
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

