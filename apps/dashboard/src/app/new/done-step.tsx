'use client';
import Link from 'next/link';
import { useRef, useState } from 'react';
import { CopyButton } from '@/components/copy-button';
import { button, buttonGhost } from '@/components/ui';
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
      <p className="text-gray-600">
        <b className="text-gray-900">{name}</b> is ready. Add the SDK with this key; the first launch shows up under Versions.
      </p>
      <div>
        <div className="mb-1 text-xs font-medium text-gray-500">Public key (ships inside the app; it can only read the manifest and send data)</div>
        <div className="flex flex-wrap items-center gap-2">
          <code className="rounded bg-gray-50 px-2 py-1 font-mono text-xs break-all">{publicKey}</code>
          <CopyButton text={publicKey} />
        </div>
      </div>

      <div>
        <div role="tablist" aria-label="SDK" className="inline-flex rounded-md border border-line bg-white p-0.5">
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
              className={`rounded px-2.5 py-1 text-xs font-medium ${s.id === tab ? 'bg-gray-900 text-white' : 'text-gray-600 hover:bg-gray-100'}`}
            >
              {s.label}
            </button>
          ))}
        </div>
        <div role="tabpanel" id={`panel-${current.id}`} aria-labelledby={`tab-${current.id}`} className="mt-3 space-y-3">
          <div>
            <div className="mb-1 flex flex-wrap items-center justify-between gap-2 text-xs font-medium text-gray-500">
              <span>Install</span>
              <CopyButton text={current.install} />
            </div>
            <pre className="overflow-x-auto rounded-md bg-gray-50 p-3 font-mono text-xs leading-5 text-gray-800">{current.install}</pre>
          </div>
          <div>
            <div className="mb-1 flex flex-wrap items-center justify-between gap-2 text-xs font-medium text-gray-500">
              <span>Set up</span>
              <CopyButton text={current.code} label="Copy snippet" />
            </div>
            <pre tabIndex={0} className="overflow-x-auto rounded-md bg-gray-900 p-3 font-mono text-xs leading-5 text-gray-100">{current.code}</pre>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <Link href={`/p/${slug}/rules`} className={button}>Open update rules</Link>
        <Link href={`/p/${slug}`} className={buttonGhost}>Go to {name}</Link>
      </div>
    </div>
  );
}
