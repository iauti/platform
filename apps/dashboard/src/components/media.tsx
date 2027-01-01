'use client';
// The project's uploaded images (the update screen's image, spec §6.0): list, upload, drop, delete.
// Used by the Media page and by the image field's dropdown in the update rules.
import { useCallback, useEffect, useRef, useState } from 'react';
import { IMAGE_ACCEPT, IMAGE_BUCKET, imagePath, imageProblem, imageUrl } from '@/lib/images';
import { supabaseBrowser } from '@/lib/supabase/browser';

export interface MediaItem {
  /** The storage path, `<project>/<file>`. */
  path: string;
  name: string;
  url: string;
  bytes?: number;
  createdAt?: string;
}

/** The project's images, newest first, with upload and delete. */
export function useMedia(project: string | null) {
  const [items, setItems] = useState<MediaItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [uploading, setUploading] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!project) return;
    setLoading(true);
    const { data, error: failed } = await supabaseBrowser().storage.from(IMAGE_BUCKET).list(project, { limit: 500, sortBy: { column: 'created_at', order: 'desc' } });
    setLoading(false);
    setLoaded(true);
    if (failed) return setError(`Could not load your images: ${failed.message}`);
    setItems(
      (data ?? [])
        .filter((f) => f.id && !f.name.startsWith('.'))
        .map((f) => ({
          path: `${project}/${f.name}`,
          name: f.name,
          url: imageUrl(`${project}/${f.name}`),
          bytes: typeof f.metadata?.size === 'number' ? f.metadata.size : undefined,
          createdAt: f.created_at ?? undefined,
        })),
    );
  }, [project]);

  /** Uploads each file; returns the ones that made it, in order. */
  const upload = useCallback(async (files: File[]): Promise<MediaItem[]> => {
    if (!project || !files.length) return [];
    setError(null);
    const done: MediaItem[] = [];
    const problems: string[] = [];
    for (const file of files) {
      const problem = imageProblem(file);
      if (problem) { problems.push(`${file.name}: ${problem}`); continue; }
      setUploading((n) => n + 1);
      const path = imagePath(project, file);
      const { error: failed } = await supabaseBrowser().storage.from(IMAGE_BUCKET).upload(path, file, { contentType: file.type, cacheControl: '31536000', upsert: false });
      setUploading((n) => n - 1);
      if (failed) problems.push(`${file.name}: the upload failed (${failed.message}).`);
      else done.push({ path, name: path.slice(project.length + 1), url: imageUrl(path), bytes: file.size, createdAt: new Date().toISOString() });
    }
    if (problems.length) setError(problems.join(' '));
    if (done.length) setItems((list) => [...[...done].reverse(), ...list]);
    return done;
  }, [project]);

  const remove = useCallback(async (item: MediaItem) => {
    setError(null);
    const { error: failed } = await supabaseBrowser().storage.from(IMAGE_BUCKET).remove([item.path]);
    if (failed) return setError(`Could not delete ${item.name}: ${failed.message}`);
    setItems((list) => list.filter((i) => i.path !== item.path));
  }, []);

  return { items, loading, loaded, uploading: uploading > 0, error, setError, refresh, upload, remove };
}

/** Image files from a drop or a file input; anything else is left for imageProblem to explain. */
export const filesOf = (list: FileList | null | undefined): File[] => (list ? Array.from(list) : []);

/** Wraps content that accepts dropped image files; shows a highlight while a file is over it. */
export function DropZone({ onFiles, disabled, className = '', activeClassName = 'border-accent bg-accent-soft', children }: { onFiles: (files: File[]) => void; disabled?: boolean; className?: string; activeClassName?: string; children: React.ReactNode }) {
  const [over, setOver] = useState(false);
  const depth = useRef(0);
  const hasFiles = (e: React.DragEvent) => Array.from(e.dataTransfer.types).includes('Files');
  return (
    <div
      className={`${className} ${over ? activeClassName : ''}`}
      onDragEnter={(e) => { if (disabled || !hasFiles(e)) return; e.preventDefault(); depth.current += 1; setOver(true); }}
      onDragOver={(e) => { if (disabled || !hasFiles(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; }}
      onDragLeave={() => { depth.current = Math.max(0, depth.current - 1); if (!depth.current) setOver(false); }}
      onDrop={(e) => { if (disabled || !hasFiles(e)) return; e.preventDefault(); depth.current = 0; setOver(false); onFiles(filesOf(e.dataTransfer.files)); }}
    >
      {children}
    </div>
  );
}

/** A hidden file input and the function that opens it. */
export function useFilePicker(onFiles: (files: File[]) => void, multiple = false) {
  const ref = useRef<HTMLInputElement>(null);
  const input = (
    <input ref={ref} type="file" accept={IMAGE_ACCEPT} multiple={multiple} className="hidden" onChange={(e) => { onFiles(filesOf(e.target.files)); e.target.value = ''; }} />
  );
  return { input, open: () => ref.current?.click() };
}

export const formatBytes = (n?: number) => (n == null ? '' : n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

/** The original file name, without the random prefix the upload added. */
export const displayName = (name: string) => {
  const rest = name.replace(/^[0-9a-f]{8}-?/, '');
  return rest.startsWith('.') ? `image${rest}` : rest || name;
};

/** Loads the project's images once, the first time `when` is true. */
export function useLoadOnce(media: ReturnType<typeof useMedia>, when = true) {
  const { loaded, loading, refresh } = media;
  useEffect(() => { if (when && !loaded && !loading) void refresh(); }, [when, loaded, loading, refresh]);
}
