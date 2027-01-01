import { useTranslations } from 'next-intl';
import { ButtonLink, Card, EmptyState, Logo } from '@/components/ui';

export default function NotFound() {
  const t = useTranslations('Projects.notFound');
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-8 px-4">
      <Logo />
      <Card className="w-full max-w-md">
        <EmptyState title={<h1>{t('title')}</h1>} action={<ButtonLink href="/dashboard">{t('back')}</ButtonLink>}>
          {t('body')}
        </EmptyState>
      </Card>
    </main>
  );
}
