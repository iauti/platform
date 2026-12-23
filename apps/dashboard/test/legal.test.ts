import { describe, expect, it } from 'vitest';
import { COMPANY, LEGAL_LINKS, PUBLIC_LEGAL_PATHS } from '../src/lib/legal';

describe('legal pages', () => {
  it('terms, privacy and imprint are public paths and in the footer', () => {
    expect(PUBLIC_LEGAL_PATHS).toEqual(['/terms', '/privacy', '/imprint']);
    expect(LEGAL_LINKS.map((l) => l.label)).toEqual(['Terms', 'Privacy', 'Imprint']);
  });
  it('uses the published imprint facts; unpublished ones stay null (shown as TODO)', () => {
    expect(COMPANY).toMatchObject({ name: 'IAUTI-LABS SRL', email: 'hello@iautilabs.com', idno: '1022600011641' });
    const missing = Object.entries(COMPANY).filter(([, v]) => v === null).map(([k]) => k);
    expect(missing).toEqual(['phone', 'vatId', 'register', 'businessPurpose', 'supervisoryAuthority']);
  });
});
