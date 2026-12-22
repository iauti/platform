'use client';
import { input } from '@/components/ui';
import { isObj, platformName, RANGE_OP_LABEL, RANGE_OPS, setKey, type Obj } from '@/lib/manifest-form';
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

const SOURCES = ['appstore', 'testflight', 'play', 'sideload', 'dev', 'unknown'];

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
}

export function ConditionEditor({ value, onChange, platforms }: Props) {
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
      {active.length === 0 ? <div className="text-xs text-gray-500">Applies to everyone. Add a condition to narrow it down; all conditions must match.</div> : null}
      {active.map((k) => (
        <div key={k.key} className="flex items-start gap-2 rounded-md bg-gray-50 p-2">
          <div className="w-32 shrink-0 pt-1.5 text-xs font-medium text-gray-600">{k.label}</div>
          <div className="min-w-0 flex-1">
            <Row kind={k.key} value={when[k.key]} onChange={(v) => set(k.key, v)} platforms={platforms} />
          </div>
          <button type="button" onClick={() => remove(k.key)} className="rounded px-1.5 py-1 text-xs text-gray-400 hover:bg-gray-200 hover:text-gray-800" aria-label={`Remove ${k.label}`}>✕</button>
        </div>
      ))}
      {free.length ? (
        <select
          value=""
          onChange={(e) => { if (e.target.value) onChange({ ...when, [e.target.value]: DEFAULTS[e.target.value] }); }}
          className="cursor-pointer rounded-md border border-dashed border-line bg-white px-2 py-1 text-xs text-gray-600 outline-none hover:border-gray-400"
        >
          <option value="">+ Add condition…</option>
          {free.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}
        </select>
      ) : null}
    </div>
  );
}

function Row({ kind, value, onChange, platforms }: { kind: string; value: unknown; onChange: (v: unknown) => void; platforms: string[] }) {
  switch (kind) {
    case 'platform': {
      const list = typeof value === 'string' ? [value] : Array.isArray(value) ? value.map(String) : [];
      const options = [...new Set([...platforms, ...list])];
      return (
        <div className="flex flex-wrap gap-3 pt-1">
          {options.length === 0 ? <span className="text-xs text-gray-500">Add a platform first.</span> : null}
          {options.map((p) => (
            <label key={p} className="flex items-center gap-1.5 text-sm">
              <input
                type="checkbox"
                checked={list.includes(p)}
                onChange={(e) => {
                  const next = e.target.checked ? [...list, p] : list.filter((x) => x !== p);
                  // One platform is written as a string, like the spec examples.
                  onChange(next.length === 1 ? next[0] : next);
                }}
                className="size-4 accent-[var(--color-accent)]"
              />
              {platformName(p)}
            </label>
          ))}
        </div>
      );
    }
    case 'version':
    case 'os':
      return <RangeEditor value={value} onChange={onChange} numeric={false} placeholder={kind === 'os' ? '17.0' : '1.4.2'} />;
    case 'build':
      return <RangeEditor value={value} onChange={onChange} numeric placeholder="41" />;
    case 'rollout':
      return (
        <div className="flex items-center gap-2">
          <div className="w-28"><NumberInput value={typeof value === 'number' ? value : undefined} min={0} max={100} step={0.5} onChange={(v) => onChange(v ?? 0)} /></div>
          <span className="text-xs text-gray-500">% of installs, picked at random but stable per install</span>
        </div>
      );
    case 'region':
      return <ListInput value={Array.isArray(value) ? value.map(String) : []} onChange={(v) => onChange(v.map((x) => x.toUpperCase()))} placeholder="AT, DE, MD" />;
    case 'installSource': {
      const list = Array.isArray(value) ? value.map(String) : [];
      return (
        <div className="flex flex-wrap gap-3 pt-1">
          {SOURCES.map((s) => (
            <label key={s} className="flex items-center gap-1.5 text-sm">
              <input type="checkbox" checked={list.includes(s)} onChange={(e) => onChange(e.target.checked ? [...list, s] : list.filter((x) => x !== s))} className="size-4 accent-[var(--color-accent)]" />
              {s}
            </label>
          ))}
        </div>
      );
    }
    case 'window': {
      const w = isObj(value) ? value : {};
      return (
        <div className="flex flex-wrap items-center gap-2 text-xs text-gray-500">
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
          <ListInput value={Array.isArray(value) ? value.map(String) : []} onChange={onChange} placeholder="SHA-256 of install ids" />
          <div className="mt-1 text-xs text-gray-400">Lowercase hex SHA-256 of the install id (the SDK&apos;s installHash). Use it to test on your own phone.</div>
        </div>
      );
    default:
      return <code className="text-xs">{JSON.stringify(value)}</code>;
  }
}

/** { lt: "0.2.0", gte: "0.1.0" } as rows of operator + value. */
function RangeEditor({ value, onChange, numeric, placeholder }: { value: unknown; onChange: (v: unknown) => void; numeric: boolean; placeholder: string }) {
  const r: Obj = isObj(value) ? value : {};
  const entries = Object.entries(r);
  const parse = (s: string) => (numeric ? (s === '' ? undefined : Number(s)) : s);
  const write = (list: [string, unknown][]) => onChange(Object.fromEntries(list));
  const free = RANGE_OPS.filter((op) => !(op in r));
  return (
    <div className="space-y-1.5">
      {entries.map(([op, v], i) => (
        <div key={op} className="flex items-center gap-2">
          <select
            value={op}
            onChange={(e) => write(entries.map(([k, x], j) => (j === i ? [e.target.value, e.target.value === 'in' ? [] : Array.isArray(x) ? '' : x] : [k, x])))}
            className={`${input} w-28 cursor-pointer`}
          >
            {[op, ...free].map((o) => <option key={o} value={o}>{RANGE_OP_LABEL[o]}</option>)}
          </select>
          {op === 'in' ? (
            <ListInput
              value={Array.isArray(v) ? v.map(String) : []}
              placeholder={`${placeholder}, …`}
              onChange={(list) => write(entries.map(([k, x], j) => (j === i ? [k, numeric ? list.map(Number) : list] : [k, x])))}
            />
          ) : (
            <TextInput
              mono
              value={v === undefined ? '' : String(v)}
              placeholder={placeholder}
              onChange={(s) => write(entries.map(([k, x], j) => (j === i ? [k, parse(s)] : [k, x])))}
            />
          )}
          {entries.length > 1 ? (
            <button type="button" className="text-xs text-gray-400 hover:text-gray-800" onClick={() => write(entries.filter((_, j) => j !== i))}>✕</button>
          ) : null}
        </div>
      ))}
      {free.length && entries.length < 2 ? (
        <button type="button" className="text-xs text-accent" onClick={() => write([...entries, [free[0]!, free[0] === 'in' ? [] : numeric ? undefined : '']])}>+ and</button>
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
          <div key={i} className="flex items-center gap-2">
            <div className="w-36"><TextInput mono value={String(f.fact ?? '')} placeholder="plan" onChange={(s) => update({ ...f, fact: s })} /></div>
            <select
              value={op}
              onChange={(e) => update({ fact: f.fact, [e.target.value]: e.target.value === 'exists' ? true : e.target.value === 'in' ? [] : '' })}
              className={`${input} w-28 cursor-pointer`}
            >
              {FACT_OPS.map((o) => <option key={o} value={o}>{FACT_LABEL[o]}</option>)}
            </select>
            {op === 'exists' ? (
              <select value={String(v)} onChange={(e) => update({ fact: f.fact, exists: e.target.value === 'true' })} className={`${input} w-28 cursor-pointer`}>
                <option value="true">yes</option>
                <option value="false">no</option>
              </select>
            ) : op === 'in' ? (
              <ListInput value={Array.isArray(v) ? v.map(String) : []} placeholder="pro, team" onChange={(l) => update({ fact: f.fact, in: l.map(parseValue) })} />
            ) : (
              <TextInput mono value={v === undefined ? '' : typeof v === 'string' ? v : JSON.stringify(v)} placeholder="pro" onChange={(s) => update({ fact: f.fact, [op]: ['lt', 'lte', 'gt', 'gte'].includes(op) ? Number(s) : parseValue(s) })} />
            )}
            <button type="button" className="text-xs text-gray-400 hover:text-gray-800" onClick={() => write(list.filter((_, j) => j !== i))}>✕</button>
          </div>
        );
      })}
      <button type="button" className="text-xs text-accent" onClick={() => write([...list, { fact: '', eq: '' }])}>+ and</button>
      <div className="text-xs text-gray-400">Facts are values your app passes to the SDK, such as the plan or a feature flag.</div>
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
      className={`${input} w-auto`}
    />
  );
}

