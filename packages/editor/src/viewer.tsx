import { Fragment, type ReactNode } from 'react';
import { parseText, type TextBlock, type TextInline } from '@iauti/platform';

/**
 * Markdown shown the way apps show it: read with the SDKs' own `parseText` (spec §10.1), so a
 * single newline is a line break, links are only https/http/mailto, and anything else stays text,
 * exactly as in the iOS, Android and React Native renderers. Works in server components.
 */
export function Markdown({ source, className }: { source: string; className?: string }) {
  if (!source.trim()) return null;
  return <div className={`platform-text ${className ?? ''}`}>{parseText(source).map(block)}</div>;
}

function block(b: TextBlock, key: number): ReactNode {
  if ('p' in b) return <p key={key}>{inline(b.p)}</p>;
  if ('ul' in b) return <ul key={key}>{b.ul.map((item, i) => <li key={i}>{inline(item)}</li>)}</ul>;
  return (
    <ol key={key} start={b.start === 1 ? undefined : b.start}>
      {b.ol.map((item, i) => <li key={i}>{inline(item)}</li>)}
    </ol>
  );
}

function inline(nodes: TextInline[]): ReactNode[] {
  return nodes.map((n, k) => {
    if (typeof n === 'string') return <Fragment key={k}>{lines(n)}</Fragment>;
    if ('b' in n) return <strong key={k}>{inline(n.b)}</strong>;
    if ('i' in n) return <em key={k}>{inline(n.i)}</em>;
    return (
      <a key={k} href={n.a} target="_blank" rel="noopener noreferrer nofollow">
        {inline(n.c)}
      </a>
    );
  });
}

/** Every newline inside a block is a line break (spec §10.1). */
function lines(text: string): ReactNode[] {
  return text.split('\n').flatMap((line, i) => (i === 0 ? [line] : [<br key={i} />, line]));
}
