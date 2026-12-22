import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Markdown } from '../src/viewer';

describe('Markdown', () => {
  it('renders bold, links and lists', () => {
    const html = renderToString(<Markdown source={'**Fixed** in [1.2](https://example.com)\n\n- a\n- b'} />);
    expect(html).toContain('<strong>Fixed</strong>');
    expect(html).toContain('href="https://example.com"');
    expect(html).toContain('<ul>');
  });

  it('renders nothing for empty text', () => {
    expect(renderToString(<Markdown source="  " />)).toBe('');
  });

  it('does not render raw HTML', () => {
    expect(renderToString(<Markdown source={'<img src=x onerror=alert(1)>'} />)).not.toContain('<img');
  });
});

describe('links', () => {
  it('drops javascript: links', () => {
    const html = renderToString(<Markdown source={'[x](javascript:alert(1))'} />);
    expect(html).not.toContain('javascript:');
  });
});
