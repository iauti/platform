'use client';
import { useRef, useState, type ComponentProps } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from './button';
import { Textarea } from './field';
import { errorClass } from './styles';

/** Text files only (keys, certificates, JSON): 64 KB is far above any of them. */
export const MAX_TEXT_FILE_BYTES = 64 * 1024;

/** Why a file could not be read: `Common.file.<error>` with the file's name and the limit in KB. */
export type TextFileError = { error: 'tooLarge' | 'notText'; name: string; kb: number };

/** Reads a dropped or picked file as text, or says why not. Pure apart from `file.text()`. */
export async function readTextFile(file: Pick<File, 'size' | 'name' | 'text'>, maxBytes = MAX_TEXT_FILE_BYTES): Promise<{ text: string } | TextFileError> {
  const kb = Math.round(maxBytes / 1024);
  if (file.size > maxBytes) return { error: 'tooLarge', name: file.name, kb };
  const text = await file.text();
  if (text.includes('\u0000')) return { error: 'notText', name: file.name, kb };
  return { text: text.trim() };
}

type Props = Omit<ComponentProps<typeof Textarea>, 'value' | 'defaultValue' | 'onChange'> & {
  /** File types the picker offers, e.g. ".p8" or ".json,application/json". */
  accept?: string;
  /** Label of the upload button. */
  uploadLabel?: string;
  /** Called after a file was read into the field (e.g. to fill a key id from its name). */
  onFile?: (file: { name: string; text: string }) => void;
};

/**
 * A text field for keys, certificates and JSON that can also be filled from a file: pick one,
 * drop one on the field, or paste the text as before. The file is read in the browser into the
 * field, so the form posts plain text and nothing else changes. Uncontrolled, so a form reset
 * after saving clears it.
 */
export function FileTextarea({ accept, uploadLabel, onFile, className = '', ...props }: Props) {
  const t = useTranslations('Common.file');
  const area = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<string | null>(null);
  const [over, setOver] = useState(false);

  async function load(file: File | undefined) {
    if (!file || !area.current) return;
    const read = await readTextFile(file);
    if ('error' in read) {
      setProblem(t(read.error, { name: read.name, kb: read.kb }));
      setLoaded(null);
      return;
    }
    area.current.value = read.text;
    setProblem(null);
    setLoaded(file.name);
    onFile?.({ name: file.name, text: read.text });
  }

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <Textarea
        ref={area}
        {...props}
        className={`${over ? 'border-accent bg-accent-wash' : ''} ${className}`}
        onInput={() => setLoaded(null)}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          void load(e.dataTransfer.files[0]);
        }}
      />
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <input ref={picker} type="file" accept={accept} className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => {
          void load(e.target.files?.[0]);
          e.target.value = '';
        }} />
        <Button variant="secondary" size="sm" onClick={() => picker.current?.click()}>{uploadLabel ?? t('upload')}</Button>
        <span className="min-w-0 truncate text-label text-muted" role="status">{loaded ? t('read', { name: loaded }) : t('hint')}</span>
      </div>
      {problem ? <span className={errorClass} role="alert">{problem}</span> : null}
    </div>
  );
}
