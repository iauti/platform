'use client';
import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { CopyButton } from '@/components/copy-button';
import { SdkSnippets } from '@/components/sdk-snippets';
import { ButtonLink, Code, labelClass } from '@/components/ui';
import { setupSnippets, type Snippet } from '@/lib/snippets';
import { highlightSetup } from './actions';

interface Props {
  slug: string;
  name: string;
  publicKey: string;
  apiHost: string;
  iosBundleId?: string;
  /** The SDK tab to open first (the platforms the app ships on). */
  initial?: Snippet['id'];
}

export function DoneStep({ slug, name, publicKey, apiHost, iosBundleId, initial = 'react-native' }: Props) {
  const t = useTranslations('NewApp.done');
  const plain = setupSnippets({ slug, publicKey, apiHost, ...(iosBundleId ? { iosBundleId } : {}) });
  // Plain first, then the coloured version from the server (same text, so nothing moves).
  const [snippets, setSnippets] = useState<Awaited<ReturnType<typeof highlightSetup>>>(plain);
  useEffect(() => {
    let live = true;
    highlightSetup({ slug, publicKey, apiHost, ...(iosBundleId ? { iosBundleId } : {}) }).then((s) => { if (live) setSnippets(s); }, () => {});
    return () => { live = false; };
  }, [slug, publicKey, apiHost, iosBundleId]);

  return (
    <div className="space-y-5">
      <p className="text-body text-body-2">
        {t.rich('ready', { name, b: (c) => <b className="text-ink">{c}</b> })}
      </p>
      <div>
        <div className={`${labelClass} mb-1.5`}>{t('key')}</div>
        <div className="flex flex-wrap items-center gap-2">
          <Code className="break-all">{publicKey}</Code>
          <CopyButton text={publicKey} />
        </div>
      </div>

      <SdkSnippets snippets={snippets} initial={initial} />

      <div className="flex flex-wrap gap-2">
        <ButtonLink href={`/p/${slug}/rules`} variant="primary">{t('openRules')}</ButtonLink>
        <ButtonLink href={`/p/${slug}`}>{t('goTo', { name })}</ButtonLink>
      </div>
    </div>
  );
}
