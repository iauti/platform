import { renderToReactElement } from '@tiptap/static-renderer/pm/react';
import { parseMarkdown, textExtensions } from './schema';

/** Markdown shown the way apps show it (bold, italic, links, lists). Works in server components. */
export function Markdown({ source, className }: { source: string; className?: string }) {
  if (!source.trim()) return null;
  return (
    <div className={`platform-text ${className ?? ''}`}>
      {renderToReactElement({ content: parseMarkdown(source), extensions: textExtensions() })}
    </div>
  );
}
