import { describe, expect, it } from 'vitest';
import { markdownToPlainText, parseMarkdown, toMarkdown } from '../src/schema';

const roundTrip = (md: string) => toMarkdown(parseMarkdown(md));

describe('markdown', () => {
  it('keeps bold, italic, links and lists', () => {
    expect(roundTrip('Hi **there**, see *this* and [the docs](https://example.com).')).toBe(
      'Hi **there**, see *this* and [the docs](https://example.com).',
    );
    expect(roundTrip('- one\n- two')).toBe('- one\n- two');
    expect(roundTrip('1. one\n2. two')).toBe('1. one\n2. two');
  });

  it('keeps paragraphs', () => {
    expect(roundTrip('First.\n\nSecond.')).toBe('First.\n\nSecond.');
  });

  it('plain text stays plain', () => {
    expect(roundTrip('A new version of Suitcase is ready.')).toBe('A new version of Suitcase is ready.');
  });

  it('reads as plain text', () => {
    expect(markdownToPlainText('**Update** now: [store](https://x.y)\n- a\n- b')).toBe('Update now: store\n• a\n• b');
  });
});
