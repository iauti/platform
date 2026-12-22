import { codeBlock, codeInline } from './styles';

export function Code({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return <code className={`${codeInline} ${className}`}>{children}</code>;
}

/** A block of code or JSON. `dark` for snippets to paste, `light` for commands and previews. */
export function CodeBlock({ children, tone = 'dark', className = '', ...props }: { children: React.ReactNode; tone?: keyof typeof codeBlock; className?: string } & React.HTMLAttributes<HTMLPreElement>) {
  return <pre className={`${codeBlock[tone]} ${className}`} {...props}>{children}</pre>;
}
