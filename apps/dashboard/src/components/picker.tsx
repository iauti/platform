'use client';
import { useId, useMemo, useRef, useState } from 'react';

export interface PickerOption {
  value: string;
  label: string;
  /** Shown after the label, dimmed: the code, a count. */
  hint?: string;
  /** A flag or symbol before the label. */
  icon?: string;
}

/** Accent- and case-insensitive. "osterr" finds Österreich, "at" finds AT. */
const fold = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

function useList(options: PickerOption[], query: string, exclude: readonly string[]) {
  return useMemo(() => {
    const q = fold(query.trim());
    const left = options.filter((o) => !exclude.includes(o.value));
    if (!q) return left;
    // Exact code first, then label prefix, then anywhere.
    const score = (o: PickerOption) => {
      const v = fold(o.value);
      const l = fold(o.label);
      if (v === q) return 0;
      if (l.startsWith(q) || v.startsWith(q)) return 1;
      if (l.includes(q) || v.includes(q) || fold(o.hint ?? '').includes(q)) return 2;
      return 9;
    };
    return left.map((o) => [score(o), o] as const).filter(([s]) => s < 9).sort((a, b) => a[0] - b[0]).map(([, o]) => o);
  }, [options, query, exclude]);
}

interface MenuProps {
  id: string;
  list: PickerOption[];
  active: number;
  onPick: (v: string) => void;
  onHover: (i: number) => void;
  custom?: string | null;
  empty: string;
}

function Menu({ id, list, active, onPick, onHover, custom, empty }: MenuProps) {
  return (
    <ul id={id} role="listbox" className="absolute top-full right-0 left-0 z-30 mt-1 max-h-64 overflow-y-auto rounded-md border border-line bg-white py-1 shadow-lg">
      {list.map((o, i) => (
        <li
          key={o.value}
          role="option"
          aria-selected={i === active}
          onMouseDown={(e) => { e.preventDefault(); onPick(o.value); }}
          onMouseEnter={() => onHover(i)}
          className={`flex cursor-pointer items-center gap-2 px-3 py-1.5 text-sm ${i === active ? 'bg-accent-soft text-accent' : 'text-gray-800'}`}
        >
          {o.icon ? <span className="w-5 shrink-0 text-center">{o.icon}</span> : null}
          <span className="min-w-0 flex-1 truncate">{o.label}</span>
          {o.hint ? <span className="shrink-0 font-mono text-xs text-gray-400">{o.hint}</span> : null}
        </li>
      ))}
      {custom ? (
        <li
          role="option"
          aria-selected={active === list.length}
          onMouseDown={(e) => { e.preventDefault(); onPick(custom); }}
          onMouseEnter={() => onHover(list.length)}
          className={`cursor-pointer px-3 py-1.5 text-sm ${active === list.length ? 'bg-accent-soft text-accent' : 'text-gray-600'}`}
        >
          Use <span className="font-mono">{custom}</span>
        </li>
      ) : null}
      {!list.length && !custom ? <li className="px-3 py-2 text-sm text-gray-400">{empty}</li> : null}
    </ul>
  );
}

interface BaseProps {
  options: PickerOption[];
  placeholder?: string;
  /** Accept typed values that are not in the list, when this returns the normalized value. */
  custom?: (typed: string) => string | null;
  empty?: string;
  className?: string;
}

function useCombobox(props: BaseProps & { exclude: readonly string[]; onPick: (v: string) => void }) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const list = useList(props.options, query, props.exclude);
  const typed = query.trim();
  const customValue = typed && props.custom ? props.custom(typed) : null;
  const custom = customValue && !props.options.some((o) => o.value === customValue) && !props.exclude.includes(customValue) ? customValue : null;
  const total = list.length + (custom ? 1 : 0);

  const pick = (v: string) => { props.onPick(v); setQuery(''); setActive(0); };
  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setActive((a) => Math.min(a + 1, Math.max(total - 1, 0))); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
    else if (e.key === 'Enter') {
      if (!open || !total) return;
      e.preventDefault();
      const o = list[active];
      if (o) pick(o.value);
      else if (custom) pick(custom);
    } else if (e.key === 'Escape') { setOpen(false); }
  };
  return { query, setQuery, open, setOpen, active, setActive, list, custom, pick, onKeyDown };
}

/** Choose one value from a searchable list. */
export function Picker({ value, onChange, ...props }: BaseProps & { value: string | undefined; onChange: (v: string) => void }) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const c = useCombobox({ ...props, exclude: [], onPick: (v) => { onChange(v); c.setOpen(false); input.current?.blur(); } });
  const current = props.options.find((o) => o.value === value);
  return (
    <div className={`relative ${props.className ?? ''}`}>
      <div className="flex items-center rounded-md border border-line bg-white focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/20">
        {current?.icon && !c.open ? <span className="pl-2.5">{current.icon}</span> : null}
        <input
          ref={input}
          role="combobox"
          aria-expanded={c.open}
          aria-controls={id}
          value={c.open ? c.query : (current?.label ?? value ?? '')}
          placeholder={c.open ? (current?.label ?? props.placeholder) : props.placeholder}
          onFocus={() => { c.setOpen(true); c.setActive(0); }}
          onBlur={() => { c.setOpen(false); c.setQuery(''); }}
          onChange={(e) => { c.setQuery(e.target.value); c.setOpen(true); c.setActive(0); }}
          onKeyDown={c.onKeyDown}
          className="min-w-0 flex-1 bg-transparent px-2.5 py-1.5 text-sm outline-none"
        />
        {current?.hint && !c.open ? <span className="pr-2 font-mono text-xs text-gray-400">{current.hint}</span> : null}
        <span className="pointer-events-none pr-2 text-xs text-gray-400">▾</span>
      </div>
      {c.open ? <Menu id={id} list={c.list} active={c.active} onPick={c.pick} onHover={c.setActive} custom={c.custom} empty={props.empty ?? 'No match'} /> : null}
    </div>
  );
}

/** Choose several values; chosen ones show as removable chips. Backspace in the empty box removes the last. */
export function MultiPicker({ value, onChange, ...props }: BaseProps & { value: readonly string[]; onChange: (v: string[]) => void }) {
  const id = useId();
  const c = useCombobox({ ...props, exclude: value, onPick: (v) => onChange([...value, v]) });
  const byValue = new Map(props.options.map((o) => [o.value, o]));
  return (
    <div className={`relative ${props.className ?? ''}`}>
      <div className="flex min-h-[34px] flex-wrap items-center gap-1 rounded-md border border-line bg-white px-1.5 py-1 focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/20">
        {value.map((v) => {
          const o = byValue.get(v);
          return (
            <span key={v} className="inline-flex items-center gap-1 rounded bg-gray-100 py-0.5 pr-1 pl-1.5 text-xs text-gray-800">
              {o?.icon ? <span>{o.icon}</span> : null}
              {o?.label ?? v}
              <button type="button" aria-label={`Remove ${o?.label ?? v}`} onClick={() => onChange(value.filter((x) => x !== v))} className="rounded px-0.5 text-gray-400 hover:bg-gray-200 hover:text-gray-800">✕</button>
            </span>
          );
        })}
        <input
          role="combobox"
          aria-expanded={c.open}
          aria-controls={id}
          value={c.query}
          placeholder={value.length ? '' : props.placeholder}
          onFocus={() => { c.setOpen(true); c.setActive(0); }}
          onBlur={() => { c.setOpen(false); c.setQuery(''); }}
          onChange={(e) => { c.setQuery(e.target.value); c.setOpen(true); c.setActive(0); }}
          onKeyDown={(e) => {
            if (e.key === 'Backspace' && !c.query && value.length) onChange(value.slice(0, -1));
            else c.onKeyDown(e);
          }}
          className="min-w-[6rem] flex-1 bg-transparent px-1 py-0.5 text-sm outline-none"
        />
      </div>
      {c.open ? <Menu id={id} list={c.list} active={c.active} onPick={c.pick} onHover={c.setActive} custom={c.custom} empty={props.empty ?? 'No match'} /> : null}
    </div>
  );
}
