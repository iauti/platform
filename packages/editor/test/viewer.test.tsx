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

describe('reads Markdown like the apps (spec §10.1, parseText)', () => {
  it('a single newline is a line break, not a space', () => {
    const html = renderToString(<Markdown source={'Line one\nLine two\n\nNext paragraph'} />);
    expect(html).toContain('<p>Line one<br/>Line two</p>');
    expect(html).toContain('<p>Next paragraph</p>');
  });

  it('numbered lists keep their start, snake_case stays text', () => {
    const html = renderToString(<Markdown source={'3. three\n4. four\n\nuse snake_case_name'} />);
    expect(html).toContain('<ol start="3"><li>three</li><li>four</li></ol>');
    expect(html).toContain('snake_case_name');
    expect(html).not.toContain('<em>');
  });

  it('headings and code stay text', () => {
    const html = renderToString(<Markdown source={'# Title\n`code`'} />);
    expect(html).toContain('<p># Title<br/>`code`</p>');
  });
});

describe('links', () => {
  it('drops javascript: links', () => {
    const html = renderToString(<Markdown source={'[x](javascript:alert(1))'} />);
    expect(html).not.toContain('javascript:');
  });
});
