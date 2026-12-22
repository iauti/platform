import { describe, expect, it } from 'vitest';
import type { ReactElement, ReactNode } from 'react';
import { PlatformText } from '../src/text';
import { opened } from './react-native.mock';

type El = ReactElement<{ children?: ReactNode; onPress?: () => void; accessibilityRole?: string }>;
const kids = (n: ReactNode): ReactNode[] => ([] as ReactNode[]).concat((n as El)?.props?.children ?? []).flat();
const text = (n: ReactNode): string => (typeof n === 'string' ? n : kids(n).map(text).join(''));
const find = (n: ReactNode, test: (e: El) => boolean): El[] =>
  typeof n === 'object' && n ? [...(test(n as El) ? [n as El] : []), ...kids(n).flatMap((c) => find(c, test))] : [];

describe('PlatformText', () => {
  it('shows plain text as typed', () => {
    const el = PlatformText({ source: '**not bold**' }) as El;
    expect(el.type).toBe('Text');
    expect(el.props.children).toBe('**not bold**');
  });
  it('renders formatted text with nested Text and tappable links', () => {
    const el = PlatformText({ source: 'Hi **you**\n\n- [docs](https://x.y)\n- two', format: 'markdown' });
    expect(text(el)).toBe('Hi you•docs•two');
    const link = find(el, (e) => e.props?.accessibilityRole === 'link');
    expect(link).toHaveLength(1);
    link[0]!.props.onPress!();
    expect(opened).toContain('https://x.y');
  });
});
