import { resolveExtensions, type Extensions, type JSONContent } from '@tiptap/core';
import { MarkdownManager } from '@tiptap/markdown';
import StarterKit from '@tiptap/starter-kit';

/**
 * What AppOps text may contain (spec §10): paragraphs and line breaks, bold, italic, links and
 * lists. Everything else is off so the Markdown stays readable as plain text in any app.
 */
export function textExtensions(): Extensions {
  return [
    StarterKit.configure({
      heading: false,
      blockquote: false,
      code: false,
      codeBlock: false,
      horizontalRule: false,
      strike: false,
      underline: false,
      link: {
        openOnClick: false,
        autolink: true,
        defaultProtocol: 'https',
        protocols: ['https', 'http', 'mailto'],
        HTMLAttributes: { rel: 'noopener noreferrer nofollow', target: '_blank' },
      },
    }),
  ];
}

let manager: MarkdownManager | null = null;
const markdown = () => (manager ??= new MarkdownManager({ extensions: resolveExtensions(textExtensions()) }));

/** Markdown → the editor's document. */
export function parseMarkdown(source: string): JSONContent {
  return markdown().parse(source);
}

/** The editor's document → Markdown. */
export function toMarkdown(doc: JSONContent): string {
  return markdown().serialize(doc).trim();
}

/** Markdown read as plain text: what an app that does not render Markdown shows, give or take. */
export function markdownToPlainText(source: string): string {
  return source
    .replace(/\[([^\]]*)\]\(([^)]*)\)/g, '$1')
    .replace(/(\*\*|__)(.+?)\1/g, '$2')
    .replace(/(\*|_)(.+?)\1/g, '$2')
    .replace(/^\s*(?:[-*+]|\d+\.)\s+/gm, '• ')
    .replace(/\\([\\`*_{}[\]()#+\-.!])/g, '$1');
}
