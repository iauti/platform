import { describe, expect, it } from 'vitest';
import { canonicalLocale, countryName, flag, languageFlag, languageName, languageOptions } from '../src/lib/locales';

describe('locales', () => {
  it('names languages and countries in English', () => {
    expect(languageName('de')).toBe('German');
    expect(languageName('de-AT')).toBe('Austrian German');
    expect(countryName('MD')).toBe('Moldova');
  });
  it('names them in the dashboard language when asked', () => {
    expect(languageName('de', 'de')).toBe('Deutsch');
    expect(countryName('AT', 'de')).toBe('Österreich');
    expect(languageOptions([], 'de').find((o) => o.value === 'en')?.label).toBe('Englisch');
  });
  it('makes flags from country codes and regional tags', () => {
    expect(flag('AT')).toBe('🇦🇹');
    expect(languageFlag('pt-BR')).toBe('🇧🇷');
    expect(languageFlag('de')).toBe('');
    expect(languageFlag('zh-Hans')).toBe('');
  });
  it('canonicalizes typed tags and rejects junk', () => {
    expect(canonicalLocale('DE-at')).toBe('de-AT');
    expect(canonicalLocale('not a tag!')).toBeNull();
  });
  it('lists languages sorted by name, with extras included', () => {
    const o = languageOptions(['gsw']);
    expect(o.some((x) => x.value === 'gsw')).toBe(true);
    expect(o.map((x) => x.label)).toEqual([...o.map((x) => x.label)].sort((a, b) => a.localeCompare(b)));
  });
});
