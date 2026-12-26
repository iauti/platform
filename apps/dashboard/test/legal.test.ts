import { describe, expect, it } from 'vitest';
import { COMPANY, LEGAL_LINKS, PUBLIC_LEGAL_PATHS } from '../src/lib/legal';

describe('legal pages', () => {
  it('terms, privacy and imprint are public paths and in the footer', () => {
    expect(PUBLIC_LEGAL_PATHS).toEqual(['/terms', '/privacy', '/imprint']);
    expect(LEGAL_LINKS.map((l) => l.label)).toEqual(['Terms', 'Privacy', 'Imprint']);
  });
  it('uses the register facts; unpublished ones stay null (shown as TODO)', () => {
    expect(COMPANY).toMatchObject({ name: 'IG Next e.U.', brand: 'IAUTI LABS', register: 'FN 649485a, Handelsgericht Wien' });
    const missing = Object.entries(COMPANY).filter(([, v]) => v === null).map(([k]) => k);
    expect(missing).toEqual(['vatId', 'trade', 'tradeAuthority']);
  });
});
