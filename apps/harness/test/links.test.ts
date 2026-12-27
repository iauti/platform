import { describe, expect, it } from 'vitest';
import { parseLink, parseLiveLink } from '../src/links';
import { SCENARIOS } from '../src/scenarios/catalogue';

const id = SCENARIOS[0]!.id;

describe('parseLink', () => {
  it('reads the case from the query or the path', () => {
    expect(parseLink(`iauti-harness://scenario/${id}?case=2`)).toMatchObject({ id, caseIndex: 2 });
    expect(parseLink(`iauti-harness://scenario/${id}/3`)).toMatchObject({ id, caseIndex: 3 });
    expect(parseLink(`iauti-harness://scenario/${id}`)).toMatchObject({ id, caseIndex: 0 });
  });

  it('carries theme and locale, as Android tests pass them', () => {
    const r = parseLink(`iauti-harness://scenario/${id}?case=1&theme=dark&locale=de-AT`);
    expect(r).toMatchObject({ caseIndex: 1, theme: 'dark', locale: 'de-AT' });
  });

  it('gives each link a new count, so the same link twice restarts the scenario', () => {
    const a = parseLink(`iauti-harness://scenario/${id}`)!;
    const b = parseLink(`iauti-harness://scenario/${id}`)!;
    expect(b.n).toBeGreaterThan(a.n);
  });

  it('rejects unknown scenarios and other links', () => {
    expect(parseLink('iauti-harness://scenario/no-such-scenario')).toBeNull();
    expect(parseLink('iauti-harness://live')).toBeNull();
    expect(parseLink('https://example.com')).toBeNull();
  });
});

describe('parseLiveLink', () => {
  it('opens the live screen, with a key when the link carries one', () => {
    expect(parseLiveLink('iauti-harness://live')).toEqual({});
    expect(parseLiveLink('iauti-harness://live?key=ipk_abc')).toEqual({ key: 'ipk_abc' });
    expect(parseLiveLink(`iauti-harness://scenario/${id}`)).toBeNull();
  });
});
