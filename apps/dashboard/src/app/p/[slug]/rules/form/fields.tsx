'use client';
import { useEffect, useState } from 'react';
import { RichTextEditor } from '@iauti/platform-editor';
import { input } from '@/components/ui';
import { setText, splitList, type Text } from '@/lib/manifest-form';

export function Field({ label, hint, children, className = '' }: { label: string; hint?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1 block text-xs font-medium text-gray-600">{label}</span>
      {children}
      {hint ? <span className="mt-1 block text-xs text-gray-400">{hint}</span> : null}
    </label>
  );
}

export function TextInput({ value, onChange, placeholder, mono, invalid, list }: { value: string | undefined; onChange: (v: string) => void; placeholder?: string; mono?: boolean; invalid?: boolean; list?: string }) {
  return (
    <input
      list={list}
      value={value ?? ''}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      className={`${input} ${mono ? 'font-mono' : ''} ${invalid ? 'border-red-300' : ''}`}
    />
  );
}

/** Number or empty (undefined). */
export function NumberInput({ value, onChange, placeholder, min, max, step }: { value: number | undefined; onChange: (v: number | undefined) => void; placeholder?: string; min?: number; max?: number; step?: number }) {
  return (
    <input
      type="number"
      value={value ?? ''}
      min={min}
      max={max}
      step={step}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value === '' ? undefined : Number(e.target.value))}
      className={`${input} tabular-nums`}
    />
  );
}

/** A comma-separated list edited as text; commits on blur so typing "1.2," is not fought. */
export function ListInput({ value, onChange, placeholder, mono = true }: { value: string[] | undefined; onChange: (v: string[]) => void; placeholder?: string; mono?: boolean }) {
  const joined = (value ?? []).join(', ');
  const [text, setTextState] = useState(joined);
  useEffect(() => setTextState(joined), [joined]);
  return (
    <input
      value={text}
      placeholder={placeholder}
      onChange={(e) => setTextState(e.target.value)}
      onBlur={() => onChange(splitList(text))}
      className={`${input} ${mono ? 'font-mono' : ''}`}
    />
  );
}

export function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <label className="flex cursor-pointer items-start gap-2">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 size-4 accent-[var(--color-accent)]" />
      <span>
        <span className="text-sm text-gray-800">{label}</span>
        {hint ? <span className="block text-xs text-gray-400">{hint}</span> : null}
      </span>
    </label>
  );
}

export function Select<T extends string>({ value, onChange, options }: { value: T | undefined; onChange: (v: T) => void; options: { value: T; label: string }[] }) {
  return (
    <select value={value ?? ''} onChange={(e) => onChange(e.target.value as T)} className={`${input} cursor-pointer`}>
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}

/**
 * Title / body / button text. Title and button are one plain line; the body is Markdown edited
 * as rich text (spec §10). for the language picked in the switcher. Empty fields show the English
 * text as a placeholder, so a translator sees what they are translating.
 */
export type TextFormat = 'plain' | 'markdown';

/**
 * Plain text shows in a native alert; formatted text needs the app's own dialog (spec §10).
 * The format belongs to the item, so it applies to every language.
 */
export function FormatSwitch({ value, onChange }: { value: unknown; onChange: (v: TextFormat) => void }) {
  const current: TextFormat = value === 'markdown' ? 'markdown' : 'plain';
  const options: { value: TextFormat; label: string; hint: string }[] = [
    { value: 'plain', label: 'Plain', hint: 'Native alert, text as typed' },
    { value: 'markdown', label: 'Formatted', hint: "Bold, links, lists; the app's own dialog" },
  ];
  return (
    <div role="radiogroup" aria-label="Text style" className="inline-flex rounded-md border border-line p-0.5 text-xs">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={current === o.value}
          title={o.hint}
          onClick={() => onChange(o.value)}
          className={`rounded px-2 py-0.5 ${current === o.value ? 'bg-gray-900 text-white' : 'text-gray-600 hover:bg-gray-100'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function LocalizedFields({ value, locale, onChange, fields = ['title', 'body', 'action'], labels, format, onFormat }: {
  value: unknown;
  locale: string;
  onChange: (v: Text | undefined) => void;
  fields?: ('title' | 'body' | 'action')[];
  labels?: Partial<Record<'title' | 'body' | 'action', string>>;
  /** With `onFormat`, a Plain / Formatted switch decides how the body is edited. Without it, the body is always rich text. */
  format?: unknown;
  onFormat?: (v: TextFormat) => void;
}) {
  const rich = onFormat ? format === 'markdown' : true;
  const t = (value ?? {}) as Text;
  const own = t[locale] ?? {};
  const fallback = locale === 'en' ? undefined : t.en;
  const name = { title: 'Title', body: 'Text', action: 'Button', ...labels };
  return (
    <div className="space-y-2 rounded-md border border-dashed border-line p-3">
      <div className="flex items-center justify-between text-xs text-gray-500">
        <span>Message in <span className="font-mono font-medium text-gray-800">{locale}</span></span>
        <span className="flex flex-wrap items-center gap-2">
          {locale !== 'en' && !Object.keys(own).length && fallback ? <span className="text-amber-600">Not translated: apps show the English text</span> : null}
          {onFormat ? <FormatSwitch value={format} onChange={onFormat} /> : null}
        </span>
      </div>
      {fields.map((f) =>
        f === 'body' && !rich ? (
          <Field key={f} label={name[f]} hint="Shown exactly as typed, line breaks included. Works in every app, including native alerts.">
            <textarea
              rows={3}
              value={own[f] ?? ''}
              placeholder={fallback?.[f] ?? ''}
              onChange={(e) => onChange(setText(t, locale, f, e.target.value))}
              className={`${input} resize-y`}
            />
          </Field>
        ) : f === 'body' ? (
          // Not a <label>: clicks in the toolbar must not jump focus around.
          <div key={f}>
            <span className="mb-1 block text-xs font-medium text-gray-600">{name[f]}</span>
            <RichTextEditor
              minLines={2}
              ariaLabel={`${name[f]} (${locale})`}
              value={own[f] ?? ''}
              placeholder={fallback?.[f] ?? ''}
              onChange={(md) => onChange(setText(t, locale, f, md))}
            />
            <span className="mt-1 block text-xs text-gray-400">
              {onFormat ? "Bold, italic, links and lists. The app shows it in its own dialog; an app that can't render it shows the text as typed." : 'Bold, italic, links and lists; apps that show plain text read it as typed.'}
            </span>
          </div>
        ) : (
          <Field key={f} label={name[f]}>
            <TextInput value={own[f]} placeholder={fallback?.[f] ?? ''} onChange={(v) => onChange(setText(t, locale, f, v))} />
          </Field>
        ),
      )}
    </div>
  );
}

/** Up / down / remove buttons for an item in an ordered list. */
export function ItemActions({ index, count, onMove, onRemove }: { index: number; count: number; onMove: (to: number) => void; onRemove: () => void }) {
  const cls = 'rounded px-1.5 py-0.5 text-xs text-gray-500 hover:bg-gray-100 hover:text-gray-900 disabled:opacity-30';
  return (
    <div className="flex items-center gap-1">
      <button type="button" className={cls} disabled={index === 0} onClick={() => onMove(index - 1)} aria-label="Move up">↑</button>
      <button type="button" className={cls} disabled={index === count - 1} onClick={() => onMove(index + 1)} aria-label="Move down">↓</button>
      <button type="button" className={`${cls} text-red-600 hover:bg-red-50 hover:text-red-700`} onClick={onRemove}>Remove</button>
    </div>
  );
}

export function move<T>(list: T[], from: number, to: number): T[] {
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item as T);
  return next;
}
