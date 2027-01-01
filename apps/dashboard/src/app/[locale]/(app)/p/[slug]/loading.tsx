import { useTranslations } from 'next-intl';
import { cardClass } from '@/components/ui';

/** Shown at once while a project page loads, so switching pages answers immediately. */
export default function Loading() {
  const t = useTranslations('Common');
  return (
    <div aria-busy="true" aria-label={t('loading')} className="animate-pulse">
      <div className="mb-7 flex flex-col gap-2">
        <div className="h-8 w-56 rounded-control bg-line" />
        <div className="h-4 w-80 max-w-full rounded-control bg-divider" />
      </div>
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className={`${cardClass} h-28`} />
        ))}
      </div>
      <div className={`${cardClass} h-80`} />
    </div>
  );
}
