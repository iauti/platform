'use client';
import { useState } from 'react';

export function CopyButton({ text, label = 'Copy' }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setDone(true);
        setTimeout(() => setDone(false), 1500);
      }}
      className="rounded border border-line bg-white px-2 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50"
    >
      {done ? 'Copied' : label}
    </button>
  );
}
