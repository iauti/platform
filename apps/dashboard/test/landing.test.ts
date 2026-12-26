import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PLANS } from '@iauti/platform-billing';
import { FEATURES, PLAN_CARDS, PRICES } from '../src/lib/landing';

const terms = readFileSync(new URL('../src/app/(legal)/terms/page.tsx', import.meta.url), 'utf8');

describe('landing page facts', () => {
  it('prices match the terms', () => {
    expect(terms).toContain(`€${PRICES.proMonthly} per month or €${PRICES.proYearly} per year`);
  });

  it('plan cards read their limits from the billing plans', () => {
    const [free, pro] = PLAN_CARDS;
    expect(free?.items).toContain(`${PLANS.free.limits.monthlyActiveInstalls.toLocaleString('en')} monthly active installs`);
    expect(free?.items).toContain('1 app');
    expect(pro?.items).toContain('Unlimited apps');
    expect(pro?.items).toContain('25,000 monthly active installs');
    expect(pro?.price).toBe('€19');
  });

  it('every feature names a problem and a fix', () => {
    for (const f of FEATURES) expect(f.problem && f.solution).toBeTruthy();
  });
});
