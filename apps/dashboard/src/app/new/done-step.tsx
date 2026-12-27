'use client';
import { CopyButton } from '@/components/copy-button';
import { SdkSnippets } from '@/components/sdk-snippets';
import { ButtonLink, Code, labelClass } from '@/components/ui';
import { setupSnippets, type Snippet } from '@/lib/snippets';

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
  const snippets = setupSnippets({ slug, publicKey, apiHost, ...(iosBundleId ? { iosBundleId } : {}) });

  return (
    <div className="space-y-5">
      <p className="text-body text-body-2">
        <b className="text-ink">{name}</b> is ready. Add the SDK with this key; the first launch shows up under Versions.
      </p>
      <div>
        <div className={`${labelClass} mb-1.5`}>Public key (ships inside the app; it can only read the manifest and send data)</div>
        <div className="flex flex-wrap items-center gap-2">
          <Code className="break-all">{publicKey}</Code>
          <CopyButton text={publicKey} />
        </div>
      </div>

      <SdkSnippets snippets={snippets} initial={initial} />

      <div className="flex flex-wrap gap-2">
        <ButtonLink href={`/p/${slug}/rules`} variant="primary">Open update rules</ButtonLink>
        <ButtonLink href={`/p/${slug}`}>Go to {name}</ButtonLink>
      </div>
    </div>
  );
}
