import { describe, expect, it } from 'vitest';
import { createTranslator } from 'next-intl';
import en from '../messages/en';
import de from '../messages/de';
import { describeWhen, localesIn, missingIn, problems, readTrigger, setKey, setText, setTrigger, storeIdFrom, storeUrlFor, type WhenWords } from '../src/lib/manifest-form';

const when = createTranslator({ locale: 'en', messages: en, namespace: 'Rules.when' });
const words: WhenWords = (k, v) => when(k, v as never);
const whenDe = createTranslator({ locale: 'de', messages: de as typeof en, namespace: 'Rules.when' });
const wordsDe: WhenWords = (k, v) => whenDe(k, v as never);
const problem = createTranslator({ locale: 'en', messages: en, namespace: 'Rules.problems' });
const say = (p: ReturnType<typeof problems>['errors'][number]) => problem(p.key, p.values as never);

const manifest = {
  schemaVersion: 1,
  platforms: {
    ios: { minimum: '0.1.0', latest: '0.2.0', storeUrl: 'https://apps.apple.com/app/id6836793095', message: { en: { title: 'Update' }, de: { title: 'Aktualisieren' } } },
    android: { latest: '0.3.0', message: { en: { title: 'Update' } } },
  },
  rules: [{ id: 'kill', outcome: 'block', when: { platform: 'ios', version: { eq: '0.1.4' } }, message: { ru: { title: 'Сломано' } } }],
  notices: [{ id: 'n', text: { en: { title: 'Maintenance' } } }],
};

describe('languages', () => {
  it('lists en first, then languages in use, then added ones', () => {
    expect(localesIn(manifest, ['ro'])).toEqual(['en', 'de', 'ru', 'ro']);
  });
  it('counts texts missing a language', () => {
    expect(missingIn(manifest, 'de')).toBe(3);
    expect(missingIn(manifest, 'en')).toBe(1);
  });
  it('setText drops a language once all its fields are empty', () => {
    const t = setText({ en: { title: 'A' }, de: { title: 'B' } }, 'de', 'title', '');
    expect(t).toEqual({ en: { title: 'A' } });
    expect(setText({ en: { title: 'A' } }, 'en', 'title', '')).toBeUndefined();
  });
});

describe('store links', () => {
  it('builds and reads App Store and Play links', () => {
    expect(storeUrlFor('ios', 'id6836793095')).toBe('https://apps.apple.com/app/id6836793095');
    expect(storeUrlFor('android', 'com.whisperbrain.suitcase')).toBe('https://play.google.com/store/apps/details?id=com.whisperbrain.suitcase');
    expect(storeUrlFor('android', 'not a package')).toBeNull();
    expect(storeIdFrom('ios', 'https://apps.apple.com/at/app/suitcase/id6836793095?l=de')).toBe('6836793095');
    expect(storeIdFrom('android', 'https://play.google.com/store/apps/details?id=com.a.b&hl=de')).toBe('com.a.b');
  });
});

describe('describeWhen', () => {
  it('reads like a sentence', () => {
    expect(describeWhen({ platform: ['ios', 'android'], version: { lt: '0.2.0' }, rollout: 50, region: ['AT'] }, words))
      .toBe('iOS or Android · version < 0.2.0 · in AT · 50 % of installs');
    expect(describeWhen({ facts: [{ fact: 'plan', eq: 'pro' }, { fact: 'beta', exists: true }] }, words)).toBe('plan = "pro" · beta is set');
    expect(describeWhen(undefined, words)).toBe('');
  });
  it('reads like a sentence in German', () => {
    expect(describeWhen({ platform: ['ios', 'android'], version: { lt: '0.2.0' }, rollout: 12.5, installAllowlist: ['a'] }, wordsDe))
      .toBe('iOS oder Android · Version < 0.2.0 · 12,5 % der Installationen · 1 gelistete Installation');
    expect(describeWhen({ facts: [{ fact: 'beta', exists: false }] }, wordsDe)).toBe('beta ist nicht gesetzt');
  });
});

describe('problems', () => {
  it('blocks bad versions, missing ids, duplicate ids and empty notices; warns on catch-all rules', () => {
    const p = problems({
      schemaVersion: 1,
      platforms: { ios: { latest: 'latest', storeUrl: 'apps.apple.com' } },
      rules: [{ id: 'a', outcome: 'required' }, { id: 'a', outcome: 'block', when: { version: { eq: '1.0' } } }, { outcome: 'none', when: { rollout: 1 } }],
      notices: [{ id: 'n', text: {} }],
    });
    expect(p.errors.map(say)).toEqual([
      'iOS latest: "latest" is not a version like 1.4.2',
      'iOS store link must start with https://',
      'Rule id "a" is used twice',
      'Rule 3 needs an id',
      'Notice 1 has no text',
    ]);
    expect(p.warnings.map(say)).toEqual(['Rule "a" has no condition, so it applies to every user']);
    expect(problems(manifest)).toEqual({ errors: [], warnings: [] });
  });
  it('setKey removes empty values', () => {
    expect(setKey({ a: 1, b: 2 }, 'b', '')).toEqual({ a: 1 });
    expect(setKey({ a: 1 }, 'b', [])).toEqual({ a: 1 });
    expect(setKey({ a: 1 }, 'b', ['x'])).toEqual({ a: 1, b: ['x'] });
  });
});

describe('describeWhen while a rule is half filled in', () => {
  it('leaves out conditions without a value yet', () => {
    expect(describeWhen({ version: { lt: '' }, rollout: 10, facts: [{ fact: '', eq: '' }] }, words)).toBe('10 % of installs');
  });
});

describe('feedback triggers', () => {
  it('reads triggers like the SDKs: listed wins, else the legacy boolean', () => {
    expect(readTrigger({ shake: true }, 'shake')).toEqual({ action: 'ask', screenshot: 'offer', userCanDisable: false });
    expect(readTrigger({}, 'error')).toEqual({ action: 'off', screenshot: 'offer', userCanDisable: false });
    expect(readTrigger({ shake: true, triggers: { shake: { action: 'form', screenshot: 'attach', kind: 'bug', userCanDisable: true } } }, 'shake')).toEqual({
      action: 'form',
      screenshot: 'attach',
      kind: 'bug',
      userCanDisable: true,
    });
    expect(readTrigger({ onError: true, triggers: { error: { action: 'popup' } } }, 'error').action).toBe('ask');
  });
  it('writes the trigger and keeps the legacy boolean for older SDKs', () => {
    const on = setTrigger({}, 'shake', { action: 'form', screenshot: 'attach', userCanDisable: true });
    expect(on).toEqual({ shake: true, triggers: { shake: { action: 'form', screenshot: 'attach', userCanDisable: true } } });
    expect(setTrigger(on, 'shake', { action: 'off', screenshot: 'offer', userCanDisable: false })).toEqual({});
    expect(setTrigger({}, 'screenshot', { action: 'ask', screenshot: 'offer', userCanDisable: false })).toEqual({ triggers: { screenshot: { action: 'ask' } } });
  });
});
