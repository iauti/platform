'use client';
import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { RichTextEditor } from '@iauti/platform-editor';
import { dangerAction, fieldClass, hintClass, labelClass, quietAction, segmentedGroup, segmentedOption, checkbox, type FieldSize } from '@/components/ui';
import { setText, splitList, type Text } from '@/lib/manifest-form';
import { IMAGE_ACCEPT, IMAGE_BUCKET, imagePath, imageProblem, imageUrl } from '@/lib/images';
import { supabaseBrowser } from '@/lib/supabase/browser';

/** The project being edited, so image uploads land in its folder. */
export const ProjectContext = createContext<string | null>(null);

export function Field({ label, hint, children, className = '' }: { label: string; hint?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <label className={`flex min-w-0 flex-col gap-1.5 ${className}`}>
      <span className={labelClass}>{label}</span>
      {children}
      {hint ? <span className={hintClass}>{hint}</span> : null}
    </label>
  );
}

export function TextInput({ value, onChange, placeholder, mono, invalid, list, size }: { value: string | undefined; onChange: (v: string) => void; placeholder?: string; mono?: boolean; invalid?: boolean; list?: string; size?: FieldSize }) {
  return (
    <input
      list={list}
      value={value ?? ''}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      aria-invalid={invalid || undefined}
      className={fieldClass(size, mono ? 'font-mono' : '')}
    />
  );
}

/** Number or empty (undefined). */
export function NumberInput({ value, onChange, placeholder, min, max, step, size }: { value: number | undefined; onChange: (v: number | undefined) => void; placeholder?: string; min?: number; max?: number; step?: number; size?: FieldSize }) {
  return (
    <input
      type="number"
      value={value ?? ''}
      min={min}
      max={max}
      step={step}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value === '' ? undefined : Number(e.target.value))}
      className={fieldClass(size, 'tabular-nums')}
    />
  );
}

/** A comma-separated list edited as text; commits on blur so typing "1.2," is not fought. */
export function ListInput({ value, onChange, placeholder, mono = true, size }: { value: string[] | undefined; onChange: (v: string[]) => void; placeholder?: string; mono?: boolean; size?: FieldSize }) {
  const joined = (value ?? []).join(', ');
  const [text, setTextState] = useState(joined);
  useEffect(() => setTextState(joined), [joined]);
  return (
    <input
      value={text}
      placeholder={placeholder}
      onChange={(e) => setTextState(e.target.value)}
      onBlur={() => onChange(splitList(text))}
      className={fieldClass(size, mono ? 'font-mono' : '')}
    />
  );
}

export function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <label className="flex cursor-pointer items-start gap-2">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className={`${checkbox} mt-0.5`} />
      <span>
        <span className="text-control font-medium text-ink">{label}</span>
        {hint ? <span className={hintClass}>{hint}</span> : null}
      </span>
    </label>
  );
}

export function Select<T extends string>({ value, onChange, options, size }: { value: T | undefined; onChange: (v: T) => void; options: { value: T; label: string }[]; size?: FieldSize }) {
  return (
    <select value={value ?? ''} onChange={(e) => onChange(e.target.value as T)} className={fieldClass(size, 'cursor-pointer')}>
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
    <div role="radiogroup" aria-label="Text style" className={segmentedGroup()}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={current === o.value}
          title={o.hint}
          onClick={() => onChange(o.value)}
          className={segmentedOption(current === o.value)}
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
    <div className="space-y-4 rounded-field border border-line bg-surface-2 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-label text-muted">
        <span>Message in <span className="font-mono font-bold text-ink">{locale}</span></span>
        <span className="flex flex-wrap items-center gap-2">
          {locale !== 'en' && !Object.keys(own).length && fallback ? <span className="font-semibold text-warn-fg">Not translated: apps show the English text</span> : null}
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
              className={fieldClass('md', 'resize-y')}
            />
          </Field>
        ) : f === 'body' ? (
          // Not a <label>: clicks in the toolbar must not jump focus around.
          <div key={f} className="flex flex-col gap-1.5">
            <span className={labelClass}>{name[f]}</span>
            <RichTextEditor
              minLines={2}
              ariaLabel={`${name[f]} (${locale})`}
              value={own[f] ?? ''}
              placeholder={fallback?.[f] ?? ''}
              onChange={(md) => onChange(setText(t, locale, f, md))}
            />
            <span className={hintClass}>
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
  const cls = quietAction;
  return (
    <div className="flex items-center gap-1">
      <button type="button" className={cls} disabled={index === 0} onClick={() => onMove(index - 1)} aria-label="Move up">↑</button>
      <button type="button" className={cls} disabled={index === count - 1} onClick={() => onMove(index + 1)} aria-label="Move down">↓</button>
      <button type="button" className={dangerAction} onClick={onRemove}>Remove</button>
    </div>
  );
}

export function move<T>(list: T[], from: number, to: number): T[] {
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item as T);
  return next;
}

/** The update screen's image (spec §6.0): an https URL, shown above the prompt's title. Upload one or paste a link. */
export function ImageField({ value, onChange, hint }: { value: unknown; onChange: (v: string) => void; hint?: string }) {
  const project = useContext(ProjectContext);
  const url = typeof value === 'string' ? value : '';
  const bad = url !== '' && !/^https:\/\/\S+$/i.test(url);
  const [broken, setBroken] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  useEffect(() => setBroken(false), [url]);

  async function upload(file: File | undefined) {
    if (!file || !project) return;
    const problem = imageProblem(file);
    setError(problem);
    if (problem) return;
    setUploading(true);
    const path = imagePath(project, file);
    const { error: failed } = await supabaseBrowser().storage.from(IMAGE_BUCKET).upload(path, file, { contentType: file.type, cacheControl: '31536000', upsert: false });
    setUploading(false);
    if (failed) setError(`The upload failed: ${failed.message}`);
    else onChange(imageUrl(path));
  }

  const note = error ? <span className="text-danger-fg">{error}</span>
    : bad ? <span className="text-danger-fg">Use an https:// link; the apps ignore anything else.</span>
    : broken ? <span className="text-danger-fg">This link does not load as an image.</span>
    : (hint ?? 'Upload a PNG, JPEG or WebP (up to 2 MB) or paste a link. Shown above the title, at most 180 points high; wide images work best.');
  return (
    <Field label="Image (optional)" hint={note}>
      <div className="flex items-start gap-3">
        <TextInput mono value={url} invalid={bad || broken} placeholder="https://cdn.example.com/update.png" onChange={(v) => { setError(null); onChange(v); }} />
        {project ? (
          <>
            <input ref={picker} type="file" accept={IMAGE_ACCEPT} className="hidden" onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ''; }} />
            <button type="button" className={`${quietAction} shrink-0`} disabled={uploading} onClick={(e) => { e.preventDefault(); picker.current?.click(); }}>
              {uploading ? 'Uploading…' : 'Upload'}
            </button>
          </>
        ) : null}
        {url ? <button type="button" className={`${quietAction} shrink-0`} onClick={(e) => { e.preventDefault(); setError(null); onChange(''); }}>Clear</button> : null}
        {url && !bad && !broken ? (
          // eslint-disable-next-line @next/next/no-img-element -- any host the app team uses
          <img src={url} alt="" onError={() => setBroken(true)} className="h-10 w-16 shrink-0 rounded-field border border-line object-contain" />
        ) : null}
      </div>
    </Field>
  );
}
