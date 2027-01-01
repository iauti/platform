import { describe, expect, it } from 'vitest';
import en from '../messages/dashboard/en';
import de from '../messages/dashboard/de';

type Tree = { [k: string]: string | Tree };
const leaves = (t: Tree, prefix = ''): [string, string][] =>
  Object.entries(t).flatMap(([k, v]) => (typeof v === 'string' ? [[`${prefix}${k}`, v] as [string, string]] : leaves(v, `${prefix}${k}.`)));
/** ICU arguments and rich-text tags: {count}, <link>. Plural branches may differ per language. */
const args = (s: string) => [...new Set([...s.matchAll(/\{(\w+)[,}]/g)].map((m) => m[1]).concat([...s.matchAll(/<(\w+)>/g)].map((m) => `<${m[1]}>`)))].sort();

describe('dashboard messages', () => {
  for (const ns of Object.keys(en) as (keyof typeof en)[]) {
    it(`${ns}: German has every English key, with the same arguments`, () => {
      const e = new Map(leaves(en[ns] as Tree));
      const d = new Map(leaves(de[ns] as Tree));
      expect([...d.keys()].sort()).toEqual([...e.keys()].sort());
      for (const [k, v] of e) expect(args(d.get(k) ?? ''), `${ns}.${k}`).toEqual(args(v));
    });
  }
});
