'use client';
import { useTranslations } from 'next-intl';
import { Button, Card, EmptyState } from '@/components/ui';

export default function ProjectError({ error, reset }: { error: Error; reset: () => void }) {
  const t = useTranslations('Projects');
  const common = useTranslations('Common');
  return (
    <Card>
      <EmptyState title={<h1 className="text-danger-fg">{t('error.title')}</h1>} action={<Button variant="secondary" onClick={reset}>{common('tryAgain')}</Button>}>
        {error.message}
      </EmptyState>
    </Card>
  );
}
