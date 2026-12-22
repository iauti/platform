'use client';
import { useRef, useState } from 'react';
import { CopyButton } from '@/components/copy-button';
import { ButtonLink, Code, CodeBlock, labelClass, segmentedGroup, segmentedOption } from '@/components/ui';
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
  const [tab, setTab] = useState<Snippet['id']>(initial);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const current = snippets.find((s) => s.id === tab) ?? snippets[0]!;

  const onKey = (e: React.KeyboardEvent, i: number) => {
    const n = snippets.length;
    const next = e.key === 'ArrowRight' ? (i + 1) % n : e.key === 'ArrowLeft' ? (i - 1 + n) % n : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : -1;
    if (next < 0) return;
    e.preventDefault();
    setTab(snippets[next]!.id);
    tabs.current[next]?.focus();
  };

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

      <div>
        <div role="tablist" aria-label="SDK" className={`${segmentedGroup()} max-w-full overflow-x-auto`}>
          {snippets.map((s, i) => (
            <button
              key={s.id}
              ref={(el) => { tabs.current[i] = el; }}
              role="tab"
              type="button"
              id={`tab-${s.id}`}
              aria-selected={s.id === tab}
              aria-controls={`panel-${s.id}`}
              tabIndex={s.id === tab ? 0 : -1}
              onClick={() => setTab(s.id)}
              onKeyDown={(e) => onKey(e, i)}
              className={segmentedOption(s.id === tab)}
            >
              {s.label}
            </button>
          ))}
        </div>
        <div role="tabpanel" id={`panel-${current.id}`} aria-labelledby={`tab-${current.id}`} className="mt-3 space-y-3">
          <div>
            <div className={`${labelClass} mb-1.5 flex flex-wrap items-center justify-between gap-2`}>
              <span>Install</span>
              <CopyButton text={current.install} />
            </div>
            <CodeBlock tone="light">{current.install}</CodeBlock>
          </div>
          <div>
            <div className={`${labelClass} mb-1.5 flex flex-wrap items-center justify-between gap-2`}>
              <span>Set up</span>
              <CopyButton text={current.code} label="Copy snippet" />
            </div>
            <CodeBlock tabIndex={0}>{current.code}</CodeBlock>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <ButtonLink href={`/p/${slug}/rules`} variant="primary">Open update rules</ButtonLink>
        <ButtonLink href={`/p/${slug}`}>Go to {name}</ButtonLink>
      </div>
    </div>
  );
}
