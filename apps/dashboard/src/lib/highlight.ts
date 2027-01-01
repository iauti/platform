import { createHighlighterCore, type HighlighterCore, type ThemeRegistration } from 'shiki/core';
import { createJavaScriptRegexEngine } from 'shiki/engine/javascript';
import { colors, syntax as c } from '@iauti/platform-theme';
import type { CodeTokens } from '@/components/ui/code';

// Syntax colours for the code people copy (setup snippets, the landing hero), worked out on the
// server with Shiki (VS Code's grammars), so the browser gets coloured spans and no highlighter.
// Only the languages the snippets use are loaded; the JavaScript regex engine avoids WebAssembly.

export type CodeLang = 'tsx' | 'swift' | 'kotlin' | 'bash' | 'json';

/** The brand's dark code block, colours from the theme (packages/theme, `syntax`). */
const THEME: ThemeRegistration = {
  name: 'iauti-dark',
  type: 'dark',
  colors: { 'editor.background': colors['code-bg'], 'editor.foreground': c.text },
  tokenColors: [
    { settings: { foreground: c.text } },
    { scope: ['comment', 'punctuation.definition.comment'], settings: { foreground: c.comment, fontStyle: 'italic' } },
    { scope: ['keyword', 'storage', 'storage.type', 'storage.modifier', 'keyword.control', 'keyword.operator.new', 'keyword.operator.expression', 'variable.language'], settings: { foreground: c.keyword } },
    { scope: ['string', 'punctuation.definition.string', 'string.template'], settings: { foreground: c.string } },
    { scope: ['constant.numeric', 'constant.language', 'constant.character', 'support.constant'], settings: { foreground: c.number } },
    { scope: ['entity.name.function', 'support.function', 'variable.function', 'meta.function-call.generic'], settings: { foreground: c.function } },
    { scope: ['entity.name.type', 'entity.name.class', 'support.class', 'support.type', 'entity.other.inherited-class', 'entity.name.type.class'], settings: { foreground: c.type } },
    { scope: ['entity.name.tag', 'support.class.component'], settings: { foreground: c.tag } },
    { scope: ['entity.other.attribute-name', 'meta.attribute', 'storage.modifier.attribute.swift', 'punctuation.definition.attribute'], settings: { foreground: c.number } },
    { scope: ['punctuation', 'meta.brace', 'keyword.operator'], settings: { foreground: c.punctuation } },
  ],
};

let highlighter: Promise<HighlighterCore> | undefined;
const load = () =>
  (highlighter ??= createHighlighterCore({
    themes: [THEME],
    langs: [import('shiki/langs/tsx.mjs'), import('shiki/langs/swift.mjs'), import('shiki/langs/kotlin.mjs'), import('shiki/langs/bash.mjs'), import('shiki/langs/json.mjs')],
    engine: createJavaScriptRegexEngine(),
  }));

/** Lines of coloured pieces; plain text (one piece per line) if highlighting fails. */
export async function highlight(code: string, lang: CodeLang): Promise<CodeTokens> {
  try {
    const lines = (await load()).codeToTokensBase(code, { lang, theme: 'iauti-dark' });
    return lines.map((line) =>
      line.map((t) => ({ text: t.content, ...(t.color && t.color.toUpperCase() !== c.text ? { color: t.color } : {}), ...(t.fontStyle && t.fontStyle & 1 ? { italic: true } : {}) })),
    );
  } catch {
    return code.split('\n').map((text) => [{ text }]);
  }
}

/** The SDK id → the language of its setup code and of its install line. */
const LANGS: Record<string, { code: CodeLang; install: CodeLang }> = {
  'react-native': { code: 'tsx', install: 'bash' },
  swift: { code: 'swift', install: 'swift' },
  kotlin: { code: 'kotlin', install: 'kotlin' },
};

/** Adds colours to setup snippets (dashboard, wizard, landing). Unknown ids stay plain. */
export async function highlightSnippets<T extends { id: string; code: string; install?: string }>(snippets: readonly T[]): Promise<(T & { codeTokens?: CodeTokens; installTokens?: CodeTokens })[]> {
  return Promise.all(
    snippets.map(async (s) => {
      const lang = LANGS[s.id];
      if (!lang) return s;
      const [codeTokens, installTokens] = await Promise.all([highlight(s.code, lang.code), s.install ? highlight(s.install, lang.install) : undefined]);
      return { ...s, codeTokens, ...(installTokens ? { installTokens } : {}) };
    }),
  );
}
