import type { ReactNode } from 'react';
import { Linking, Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { parseText, type TextBlock, type TextFormat, type TextInline } from '@iauti/platform';

export interface PlatformTextProps {
  source: string;
  /** From the manifest (spec §10). `plain` shows the text as typed. Default `plain`. */
  format?: TextFormat;
  style?: StyleProp<TextStyle>;
  linkStyle?: StyleProp<TextStyle>;
  /** Space between blocks. Default 8. */
  gap?: number;
  /** Opens a tapped link. Default `Linking.openURL`. */
  onLink?: (url: string) => void;
  containerStyle?: StyleProp<ViewStyle>;
}

const underline: TextStyle = { textDecorationLine: 'underline' };
const bold: TextStyle = { fontWeight: '700' };
const italic: TextStyle = { fontStyle: 'italic' };

/**
 * A message body the way the manifest asks for it: plain as typed, or formatted (bold, italic,
 * links, lists; spec §10.1) with nested native `Text`. No native module, works in Expo Go.
 */
export function PlatformText({ source, format = 'plain', style, linkStyle, gap = 8, onLink, containerStyle }: PlatformTextProps) {
  if (format !== 'markdown') return <Text style={style}>{source}</Text>;
  const open = onLink ?? ((url: string) => void Linking.openURL(url).catch(() => {}));

  const inline = (nodes: TextInline[]): ReactNode[] =>
    nodes.map((n, k) => {
      if (typeof n === 'string') return n;
      if ('b' in n) return <Text key={k} style={bold}>{inline(n.b)}</Text>;
      if ('i' in n) return <Text key={k} style={italic}>{inline(n.i)}</Text>;
      return (
        <Text key={k} accessibilityRole="link" style={[underline, linkStyle]} onPress={() => open(n.a)}>
          {inline(n.c)}
        </Text>
      );
    });

  const list = (items: TextInline[][], marker: (i: number) => string, key: number) => (
    <View key={key} style={{ gap: gap / 2 }}>
      {items.map((item, i) => (
        <View key={i} style={{ flexDirection: 'row', gap: 6 }}>
          <Text style={style}>{marker(i)}</Text>
          <Text style={[{ flexShrink: 1 }, style]}>{inline(item)}</Text>
        </View>
      ))}
    </View>
  );

  const block = (b: TextBlock, key: number) =>
    'p' in b ? (
      <Text key={key} style={style}>{inline(b.p)}</Text>
    ) : 'ul' in b ? (
      list(b.ul, () => '•', key)
    ) : (
      list(b.ol, (i) => `${b.start + i}.`, key)
    );

  return <View style={[{ gap }, containerStyle]}>{parseText(source).map(block)}</View>;
}
