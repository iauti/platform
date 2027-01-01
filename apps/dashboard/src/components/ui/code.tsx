import { codeBlock, codeInline } from './styles';

/** Highlighted code (src/lib/highlight.ts): lines of pieces, each with its colour. */
export type CodeTokens = { text: string; color?: string; italic?: boolean }[][];

export function Code({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return <code className={`${codeInline} ${className}`}>{children}</code>;
}

/**
 * A block of code or JSON. `dark` for snippets to paste, `light` for commands and previews.
 * With `tokens`, the coloured version is shown (copying still takes the plain text).
 */
export function CodeBlock({ children, tokens, tone = 'dark', className = '', ...props }: { children: React.ReactNode; tokens?: CodeTokens; tone?: keyof typeof codeBlock; className?: string } & React.HTMLAttributes<HTMLPreElement>) {
  return (
    <pre className={`${codeBlock[tone]} ${className}`} {...props}>
      {tokens ? (
        <code>
          {tokens.map((line, i) => (
            <span key={i}>
              {line.map((t, j) => (t.color || t.italic ? <span key={j} style={{ color: t.color, fontStyle: t.italic ? 'italic' : undefined }}>{t.text}</span> : t.text))}
              {i < tokens.length - 1 ? '\n' : null}
            </span>
          ))}
        </code>
      ) : children}
    </pre>
  );
}
