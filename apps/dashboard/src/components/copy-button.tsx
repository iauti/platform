'use client';
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from './ui';

export function CopyButton({ text, label }: { text: string; label?: string }) {
  const t = useTranslations('Common');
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
      <span aria-live="polite">{done ? t('copied') : (label ?? t('copy'))}</span>
    </Button>
  );
}
