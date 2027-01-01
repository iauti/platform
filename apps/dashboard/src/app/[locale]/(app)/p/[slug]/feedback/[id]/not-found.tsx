import { useTranslations } from 'next-intl';
import { ButtonLink, Card, EmptyState } from '@/components/ui';

export default function ReportNotFound() {
  const t = useTranslations('Feedback');
  return (
    <Card className="mx-auto max-w-md">
      <EmptyState title={<h1>{t('notFound.title')}</h1>} action={<ButtonLink href="../feedback">{t('notFound.back')}</ButtonLink>}>
        {t('notFound.body')}
      </EmptyState>
    </Card>
  );
}
