'use client';
import { useId, useRef, useState } from 'react';
import { type CodeTokens, CodeBlock } from './code';
import { CopyButton } from './copy-button';
import { segmentedGroup, segmentedOption } from './segmented';
import { labelClass } from './styles';
import { useUiText } from './text';

export interface SdkSnippet {
  id: string;
  label: string;
  /** The install line(s); left out, the panel shows only the code. */
  install?: string;
  code: string;
  /** Accessible name of the code block, e.g. "Setup in a Swift app". */
  codeLabel?: string;
  /** Colours for `code` and `install` (highlightSnippets, on the server); plain without. */
  codeTokens?: CodeTokens;
  installTokens?: CodeTokens;
}

interface Props {
  snippets: SdkSnippet[];
  /** The tab to open first; the first snippet when it is not in the list. */
  initial?: string;
  /** Accessible name of the tab list. */
  tabsLabel?: string;
  /**
   * `setup`: install line and code, each with a copy button (dashboard, wizard).
   * `hero`: the code alone, for the landing page.
   */
  variant?: 'setup' | 'hero';
  codeClassName?: string;
}

/**
 * React Native / Swift / Kotlin (or any list) as tabs over code. Every panel is rendered and the
 * inactive ones hidden, so the server HTML already holds the first one and the others are one tap
 * away. Arrow keys, Home and End move between tabs.
 */
export function SdkSnippets({ snippets, initial, tabsLabel = 'SDK', variant = 'setup', codeClassName = '' }: Props) {
  const [tab, setTab] = useState(() => (snippets.some((s) => s.id === initial) ? initial! : snippets[0]?.id));
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const base = useId();

  const onKey = (e: React.KeyboardEvent, i: number) => {
    const n = snippets.length;
    const next = e.key === 'ArrowRight' ? (i + 1) % n : e.key === 'ArrowLeft' ? (i - 1 + n) % n : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : -1;
    if (next < 0) return;
    e.preventDefault();
    setTab(snippets[next]!.id);
    tabs.current[next]?.focus();
  };

  return (
    <div className="min-w-0">
      <div role="tablist" aria-label={tabsLabel} className={`${segmentedGroup()} max-w-full overflow-x-auto`}>
        {snippets.map((s, i) => (
          <button
            key={s.id}
            ref={(el) => { tabs.current[i] = el; }}
            role="tab"
            type="button"
            id={`${base}-tab-${s.id}`}
            aria-selected={s.id === tab}
            aria-controls={`${base}-panel-${s.id}`}
            tabIndex={s.id === tab ? 0 : -1}
            onClick={() => setTab(s.id)}
            onKeyDown={(e) => onKey(e, i)}
            className={segmentedOption(s.id === tab)}
          >
            {s.label}
          </button>
        ))}
      </div>
      {snippets.map((s) => (
        <div key={s.id} role="tabpanel" id={`${base}-panel-${s.id}`} aria-labelledby={`${base}-tab-${s.id}`} hidden={s.id !== tab} className="mt-3 space-y-3">
          {variant === 'hero' ? (
            <CodeBlock tabIndex={0} className={codeClassName} aria-label={s.codeLabel} tokens={s.codeTokens}>{s.code}</CodeBlock>
          ) : (
            <SetupPanel snippet={s} codeClassName={codeClassName} />
          )}
        </div>
      ))}
    </div>
  );
}

/** Install line and code with copy buttons. Its own component so the hero (no messages) skips it. */
function SetupPanel({ snippet: s, codeClassName }: { snippet: SdkSnippet; codeClassName: string }) {
  const t = useUiText();
  return (
    <>
      {s.install ? (
        <div>
          <div className={`${labelClass} mb-1.5 flex flex-wrap items-center justify-between gap-2`}>
            <span>{t.install}</span>
            <CopyButton text={s.install} />
          </div>
          <CodeBlock tokens={s.installTokens}>{s.install}</CodeBlock>
        </div>
      ) : null}
      <div>
        <div className={`${labelClass} mb-1.5 flex flex-wrap items-center justify-between gap-2`}>
          <span>{t.setUp}</span>
          <CopyButton text={s.code} label={t.copySnippet} />
        </div>
        <CodeBlock tabIndex={0} className={codeClassName} aria-label={s.codeLabel} tokens={s.codeTokens}>{s.code}</CodeBlock>
      </div>
    </>
  );
}
