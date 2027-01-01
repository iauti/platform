import { describe, expect, it } from 'vitest';
import { syntax } from '@iauti/platform-theme';
import { highlight, highlightSnippets } from '@iauti/platform-ui/highlight';
import { setupSnippets } from '../src/lib/snippets';

const text = (lines: { text: string }[][]) => lines.map((l) => l.map((t) => t.text).join('')).join('\n');

describe('syntax highlighting', () => {
  it('colours TypeScript without changing the text', async () => {
    const code = "import { createPlatform } from '@iauti/platform'\n// at startup\nawait ops.start()";
    const lines = await highlight(code, 'tsx');
    expect(text(lines)).toBe(code);
    const colours = lines.flat().map((t) => t.color);
    expect(colours).toContain(syntax.keyword);
    expect(colours).toContain(syntax.string);
    expect(lines[1]!.some((t) => t.italic && t.color === syntax.comment)).toBe(true);
  });

  it('colours every SDK snippet, install line included, with the same text', async () => {
    const snippets = await highlightSnippets(setupSnippets({ slug: 'my-notes', publicKey: 'ipk_x', apiHost: 'https://api.iautilabs.com/functions/v1/platform-api' }));
    for (const s of snippets) {
      expect(text(s.codeTokens!)).toBe(s.code);
      expect(text(s.installTokens!)).toBe(s.install);
      expect(s.codeTokens!.flat().some((t) => t.color === syntax.keyword), s.id).toBe(true);
    }
  });
});
