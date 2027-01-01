'use client';
import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { RichTextEditor } from '@iauti/platform-editor';
import { dangerAction, fieldClass, hintClass, labelClass, quietAction, segmentedGroup, segmentedOption, checkbox, type FieldSize } from '@/components/ui';
import { setText, splitList, type Text } from '@/lib/manifest-form';
import { DropZone, displayName, useFilePicker, useLoadOnce, useMedia } from '@/components/media';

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

/** The update screen's image (spec §6.0): an https URL, shown above the prompt's title.
 *  A dropdown with the project's uploaded images, an upload / drop area and a link box.
 *  Dropping a file on the closed field uploads and selects it. */
export function ImageField({ value, onChange, hint }: { value: unknown; onChange: (v: string) => void; hint?: string }) {
  const project = useContext(ProjectContext);
  const url = typeof value === 'string' ? value : '';
  const bad = url !== '' && !/^https:\/\/\S+$/i.test(url);
  const [broken, setBroken] = useState(false);
  const [open, setOpen] = useState(false);
  const [link, setLink] = useState('');
  const box = useRef<HTMLDivElement>(null);
  const media = useMedia(project);
  useLoadOnce(media, open);
  useEffect(() => setBroken(false), [url]);
  useEffect(() => setLink(url), [url, open]);

  // Close on a click outside or Escape.
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', down);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key); };
  }, [open]);

  const choose = (v: string) => { media.setError(null); onChange(v); setOpen(false); };
  const uploadAndChoose = async (files: File[]) => {
    const [first] = await media.upload(files.slice(0, 1));
    if (first) choose(first.url);
    else setOpen(true); // show why
  };
  const picker = useFilePicker((f) => void uploadAndChoose(f));
  const linkBad = link.trim() !== '' && !/^https:\/\/\S+$/i.test(link.trim());
  const uploaded = media.items.find((i) => i.url === url);
  const label = !url ? 'No image' : uploaded ? displayName(uploaded.name) : url.replace(/^https:\/\//, '');

  const note = media.error ? <span className="text-danger-fg">{media.error}</span>
    : bad ? <span className="text-danger-fg">Use an https:// link; the apps ignore anything else.</span>
    : broken ? <span className="text-danger-fg">This image does not load.</span>
    : (hint ?? 'Shown above the title, at most 180 points high; wide images work best. Pick one you uploaded, upload or drop a PNG, JPEG or WebP (up to 2 MB), or paste a link.');

  return (
    <div className="flex min-w-0 flex-col gap-1.5" ref={box}>
      <span className={labelClass}>Image (optional)</span>
      {picker.input}
      <div className="relative">
        <DropZone onFiles={(f) => void uploadAndChoose(f)} disabled={!project} className="rounded-field" activeClassName="ring-2 ring-accent">
          <button
            type="button"
            aria-haspopup="dialog"
            aria-expanded={open}
            onClick={() => setOpen((o) => !o)}
            className={`${fieldClass('md', 'flex w-full items-center gap-3 text-left')} ${bad || broken ? 'border-danger-fg' : ''}`}
          >
            {url && !bad && !broken ? (
              // eslint-disable-next-line @next/next/no-img-element -- any host the app team uses
              <img src={url} alt="" onError={() => setBroken(true)} className="h-7 w-12 shrink-0 rounded-control border border-line object-contain" />
            ) : (
              <span className="flex h-7 w-12 shrink-0 items-center justify-center rounded-control border border-dashed border-line-strong text-muted">＋</span>
            )}
            <span className={`min-w-0 flex-1 truncate ${url ? 'font-mono text-meta text-ink' : 'text-muted'}`}>{media.uploading ? 'Uploading…' : label}</span>
            <span aria-hidden className="text-muted">▾</span>
          </button>
        </DropZone>

        {open ? (
          <div role="dialog" aria-label="Choose an image" className="absolute top-full right-0 left-0 z-30 mt-1.5 space-y-3 rounded-field border border-line bg-surface p-3 shadow-menu">
            {project ? (
              <DropZone onFiles={(f) => void uploadAndChoose(f)} className="rounded-field border border-dashed border-line-strong p-3 text-center">
                <button type="button" className={quietAction} onClick={picker.open} disabled={media.uploading}>{media.uploading ? 'Uploading…' : 'Upload an image'}</button>
                <span className="block text-label text-muted">or drop one here · PNG, JPEG or WebP, up to 2 MB</span>
              </DropZone>
            ) : null}

            {project ? (
              <div>
                <span className={`${hintClass} mb-1.5`}>Your images</span>
                {media.loading && !media.items.length ? <span className={hintClass}>Loading…</span>
                  : !media.items.length ? <span className={hintClass}>Nothing uploaded yet.</span>
                  : (
                    <ul className="grid max-h-56 grid-cols-3 gap-2 overflow-y-auto sm:grid-cols-4">
                      {media.items.map((i) => (
                        <li key={i.path}>
                          <button
                            type="button"
                            title={displayName(i.name)}
                            onClick={() => choose(i.url)}
                            className={`block w-full overflow-hidden rounded-control border bg-ground p-1 outline-none focus-visible:shadow-focus ${i.url === url ? 'border-accent ring-2 ring-accent' : 'border-line hover:border-line-strong'}`}
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element -- our own image host */}
                            <img src={i.url} alt={displayName(i.name)} loading="lazy" className="h-14 w-full object-contain" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
              </div>
            ) : null}

            <form
              className="space-y-1.5"
              onSubmit={(e) => { e.preventDefault(); if (!linkBad) choose(link.trim()); }}
            >
              <span className={hintClass}>Or paste a link</span>
              <div className="flex gap-2">
                <TextInput mono value={link} invalid={linkBad} placeholder="https://cdn.example.com/update.png" onChange={setLink} />
                <button type="submit" className={`${quietAction} shrink-0`} disabled={linkBad || link.trim() === url}>Use link</button>
              </div>
              {linkBad ? <span className="block text-label text-danger-fg">Use an https:// link.</span> : null}
            </form>

            <div className="flex items-center justify-between border-t border-divider pt-2">
              {url ? <button type="button" className={dangerAction} onClick={() => choose('')}>Remove image</button> : <span />}
              <a href={project ? 'media' : undefined} target="_blank" rel="noopener" className={`${quietAction} ${project ? '' : 'hidden'}`}>Manage images ↗</a>
            </div>
          </div>
        ) : null}
      </div>
      <span className={hintClass}>{note}</span>
    </div>
  );
}
