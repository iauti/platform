'use client';
import { useRef, useState } from 'react';

/** Files from a drop or a file input. */
export const filesOf = (list: FileList | null | undefined): File[] => (list ? Array.from(list) : []);

/** Wraps content that accepts dropped files; shows a highlight while a file is over it. */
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

/** A hidden file input and the function that opens it. `accept` as on <input type="file">. */
export function useFilePicker(onFiles: (files: File[]) => void, { accept, multiple = false }: { accept?: string; multiple?: boolean } = {}) {
  const ref = useRef<HTMLInputElement>(null);
  const input = (
    <input ref={ref} type="file" accept={accept} multiple={multiple} className="hidden" onChange={(e) => { onFiles(filesOf(e.target.files)); e.target.value = ''; }} />
  );
  return { input, open: () => ref.current?.click() };
}
