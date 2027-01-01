'use client';
import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { CopyButton } from '@/components/copy-button';
import { DropZone, displayName, formatBytes, useFilePicker, useLoadOnce, useMedia, type MediaItem } from '@/components/media';
import { Button, Card, CardBody, EmptyState, ErrorNote, Pill, dangerAction, hintClass, textLink } from '@/components/ui';
import { dateTime } from '@/lib/format';

export function MediaLibrary({ project, slug, inUse }: { project: string; slug: string; inUse: string[] }) {
  const t = useTranslations('Media');
  const locale = useLocale();
  const media = useMedia(project);
  useLoadOnce(media);
  const picker = useFilePicker((f) => void media.upload(f), true);
  const [confirm, setConfirm] = useState<string | null>(null);
  const used = new Set(inUse);

  const remove = async (item: MediaItem) => {
    if (confirm !== item.path) return setConfirm(item.path);
    setConfirm(null);
    await media.remove(item);
  };

  return (
    <div className="space-y-4">
      {picker.input}
      <DropZone onFiles={(f) => void media.upload(f)} className="rounded-card border-2 border-dashed border-line-strong bg-surface px-6 py-8 text-center transition-colors">
        <p className="text-control font-semibold text-ink">{t('dropHere')}</p>
        <p className={`${hintClass} mt-1`}>{t('dropHint')}</p>
        <Button className="mt-3" variant="secondary" onClick={picker.open} disabled={media.uploading}>{media.uploading ? t('uploading') : t('choose')}</Button>
      </DropZone>
      {media.error ? <ErrorNote>{media.error}</ErrorNote> : null}

      <Card title={media.items.length ? t('yoursCount', { count: media.items.length }) : t('yours')}>
        {media.loading && !media.items.length ? (
          <CardBody><p className={hintClass}>{t('loading')}</p></CardBody>
        ) : !media.items.length ? (
          <EmptyState title={t('emptyTitle')}>{t.rich('emptyBody', { link: (c) => <Link className={textLink} href={`/p/${slug}/rules`}>{c}</Link> })}</EmptyState>
        ) : (
          <CardBody>
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
              {media.items.map((i) => {
                const isUsed = used.has(i.url);
                return (
                  <li key={i.path} className="flex flex-col overflow-hidden rounded-field border border-line">
                    <a href={i.url} target="_blank" rel="noopener" className="flex h-36 items-center justify-center bg-ground p-2">
                      {/* eslint-disable-next-line @next/next/no-img-element -- our own image host */}
                      <img src={i.url} alt={displayName(i.name)} loading="lazy" className="max-h-full max-w-full object-contain" />
                    </a>
                    <div className="space-y-2 p-3">
                      <div className="flex items-center gap-2">
                        <span className="min-w-0 flex-1 truncate text-control font-semibold text-ink" title={i.name}>{displayName(i.name)}</span>
                        {isUsed ? <Pill tone="success" dot>{t('live')}</Pill> : null}
                      </div>
                      <p className={hintClass}>{[formatBytes(i.bytes, locale), i.createdAt ? dateTime(i.createdAt, locale) : ''].filter(Boolean).join(' · ')}</p>
                      <div className="flex items-center justify-between gap-2">
                        <CopyButton text={i.url} label={t('copyLink')} />
                        {isUsed ? (
                          <span className={hintClass} title={t('inLiveRulesHint')}>{t('inLiveRules')}</span>
                        ) : (
                          <button type="button" className={dangerAction} onClick={() => void remove(i)} onBlur={() => setConfirm(null)}>
                            {confirm === i.path ? t('confirmDelete') : t('delete')}
                          </button>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </CardBody>
        )}
      </Card>
    </div>
  );
}
