'use client';
import { useState } from 'react';
import { Button } from './button';
import { useUiText } from './text';

export function CopyButton({ text, label }: { text: string; label?: string }) {
  const t = useUiText();
  const [done, setDone] = useState(false);
  return (
    <Button
      variant="secondary"
      size="sm"
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setDone(true);
        setTimeout(() => setDone(false), 1500);
      }}
    >
      <span aria-live="polite">{done ? t.copied : (label ?? t.copy)}</span>
    </Button>
  );
}
