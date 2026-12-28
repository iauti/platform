import { readFileSync } from 'node:fs';
import { createTranslator } from 'next-intl';
import { describe, expect, it } from 'vitest';
import { PAID_PLAN_IDS, PLANS } from '@iauti/platform-billing';
import en from '../messages/en.json';
import de from '../messages/de.json';
import { PRICES } from '../src/lib/landing';
import { routing } from '../src/i18n/routing';

const read = (file: string) => readFileSync(new URL(`../src/legal/${file}.tsx`, import.meta.url), 'utf8');
const catalogs = { en, de } as const;

/** Every leaf path of a message catalogue, with array lengths spelled out by index. */
const keys = (value: unknown, prefix = ''): string[] =>
  value && typeof value === 'object'
    ? Object.entries(value).flatMap(([k, v]) => keys(v, prefix ? `${prefix}.${k}` : k))
    : [prefix];

describe('landing page facts', () => {
  it('the terms print the prices through the locale currency formatter', () => {
    for (const l of routing.locales) expect(read(`terms.${l}`)).toContain('planPrices()');
    expect(PRICES).toEqual({ indie: { month: 8, year: 80 }, pro: { month: 19, year: 190 }, studio: { month: 49, year: 490 }, studioExtra: 10 });
  });

  it('every paid plan has a price, and every price a paid plan', () => {
    expect(Object.keys(PRICES).filter((k) => k !== 'studioExtra').sort()).toEqual(PAID_PLAN_IDS.slice().sort());
    for (const l of routing.locales) for (const id of PAID_PLAN_IDS) expect(read(`terms.${l}`)).toContain(`<b>${PLANS[id].name}</b>`);
  });

  it('plan limits come from the billing plans, formatted for each language', () => {
    const t = (locale: 'en' | 'de') => createTranslator({ locale, messages: catalogs[locale], namespace: 'Landing.pricing' });
    const installs = PLANS.free.limits.monthlyActiveInstalls;
    expect(t('en')('items.installs', { count: installs })).toBe('1,000 monthly active installs');
    expect(t('de')('items.installs', { count: installs })).toBe('1.000 monatlich aktive Installationen');
    expect(t('en')('items.installs', { count: PLANS.pro.limits.monthlyActiveInstalls })).toBe('25,000 monthly active installs');
    expect(t('en')('items.apps', { count: 1 })).toBe('1 app');
    expect(t('de')('items.apps', { count: 1 })).toBe('1 App');
  });

  it('every language has the same messages', () => {
    for (const l of routing.locales) expect(keys(catalogs[l]).sort()).toEqual(keys(en).sort());
  });
});

describe('German legal pages', () => {
  const sections = (src: string) => [...src.matchAll(/<h2>([\d.a-z]+)[ .]/g)].map((m) => m[1]);
  it.each(['terms', 'privacy', 'dpa'])('%s has the same numbered sections as the English page and the translation note', (page) => {
    const de = read(`${page}.de`);
    expect(sections(de)).toEqual(sections(read(`${page}.en`)));
    expect(de).toContain('<TranslationNote');
  });

  it('the imprint shows the same company facts', () => {
    for (const fact of ['COMPANY.register', 'COMPANY.vatId', 'COMPANY.trade', 'COMPANY.tradeAuthority', 'COMPANY.phone', 'COMPANY.owner']) {
      expect(read('imprint.de')).toContain(fact);
    }
  });
});
