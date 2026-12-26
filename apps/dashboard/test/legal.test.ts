import { describe, expect, it } from 'vitest';
import { COMPANY, LEGAL_PAGES } from '../src/lib/legal';
import { PUBLIC_PAGES, publicPageOf } from '../src/i18n/routing';

describe('legal pages', () => {
  it('the landing and legal pages are public in every language', () => {
    expect(PUBLIC_PAGES).toEqual(['/', '/terms', '/privacy', '/imprint', '/dpa']);
    expect(LEGAL_PAGES.map((p) => p.href)).toEqual(['/terms', '/privacy', '/imprint', '/dpa']);
    expect(publicPageOf('/')).toBe('/');
    expect(publicPageOf('/de')).toBe('/');
    expect(publicPageOf('/de/terms')).toBe('/terms');
    expect(publicPageOf('/en/privacy')).toBe('/privacy');
    expect(publicPageOf('/dashboard')).toBeNull();
    expect(publicPageOf('/delete')).toBeNull();
    expect(publicPageOf('/terms/x')).toBeNull();
  });
  it('uses the register facts; unpublished ones stay null (shown as TODO)', () => {
    expect(COMPANY).toMatchObject({ name: 'IG Next e.U.', brand: 'IAUTI LABS', register: 'FN 649485a, Handelsgericht Wien' });
    const missing = Object.entries(COMPANY).filter(([, v]) => v === null).map(([k]) => k);
    expect(missing).toEqual([]);
  });
});
