import { describe, expect, it } from 'vitest';
import { WITHDRAWAL_DAYS, withdrawalDeadline, withdrawalInput, withdrawalOpen, withdrawalRefund } from '../src';

const DAY = 86_400_000;
const start = Date.UTC(2026, 11, 1, 10, 0, 0); // 1 Dec 2026 10:00 UTC
const monthEnd = Date.UTC(2027, 0, 1, 10, 0, 0); // 31 days
const yearEnd = Date.UTC(2027, 11, 1, 10, 0, 0); // 365 days

describe('withdrawal window', () => {
  it('is open for 14 days from the start, to the second', () => {
    expect(WITHDRAWAL_DAYS).toBe(14);
    expect(withdrawalOpen(start, start)).toBe(true);
    expect(withdrawalOpen(start, start + 13 * DAY)).toBe(true);
    expect(withdrawalOpen(start, start + 14 * DAY)).toBe(true);
    expect(withdrawalOpen(start, start + 14 * DAY + 1000)).toBe(false);
    expect(withdrawalOpen(start, start + 30 * DAY)).toBe(false);
    expect(withdrawalDeadline(start).toISOString()).toBe('2026-12-15T10:00:00.000Z');
  });

  it('is closed without a start, before it, or for a bad date', () => {
    expect(withdrawalOpen(null, start)).toBe(false);
    expect(withdrawalOpen(undefined, start)).toBe(false);
    expect(withdrawalOpen(start, start - 1000)).toBe(false);
    expect(withdrawalOpen('not a date', start)).toBe(false);
    expect(withdrawalOpen(new Date(start).toISOString(), new Date(start + DAY))).toBe(true);
  });
});

describe('pro-rata refund', () => {
  const refund = (amount: number, receivedAt: number, periodEnd = monthEnd) => withdrawalRefund({ amount, periodStart: start, periodEnd, receivedAt });

  it('withdrawing in the first second keeps nothing', () => {
    expect(refund(1900, start)).toEqual({ amount: 1900, daysUsed: 0, daysInPeriod: 31 });
  });

  it('a started day counts as a whole day', () => {
    expect(refund(1900, start + 1000)).toEqual({ amount: Math.round((1900 * 30) / 31), daysUsed: 1, daysInPeriod: 31 });
    expect(refund(1900, start + DAY)).toMatchObject({ daysUsed: 1 });
    expect(refund(1900, start + DAY + 1)).toMatchObject({ daysUsed: 2 });
  });

  it('€19 a month, withdrawn on day 14 of 31', () => {
    // 1900 × 17/31 = 1041.94 → 1042
    expect(refund(1900, start + 13 * DAY + 3_600_000)).toEqual({ amount: 1042, daysUsed: 14, daysInPeriod: 31 });
    expect(refund(1900, start + 14 * DAY)).toEqual({ amount: 1042, daysUsed: 14, daysInPeriod: 31 });
  });

  it('€190 a year, withdrawn after 3 days and on the last day', () => {
    // 19000 × 362/365 = 18843.84 → 18844
    expect(refund(19000, start + 2 * DAY + 5, yearEnd)).toEqual({ amount: 18844, daysUsed: 3, daysInPeriod: 365 });
    // 19000 × 351/365 = 18271.23 → 18271
    expect(refund(19000, start + 14 * DAY, yearEnd)).toEqual({ amount: 18271, daysUsed: 14, daysInPeriod: 365 });
  });

  it('a 28-day February period', () => {
    const febStart = Date.UTC(2027, 1, 1);
    const out = withdrawalRefund({ amount: 1900, periodStart: febStart, periodEnd: Date.UTC(2027, 2, 1), receivedAt: febStart + 7 * DAY });
    expect(out).toEqual({ amount: Math.round((1900 * 21) / 28), daysUsed: 7, daysInPeriod: 28 });
  });

  it('never refunds more than was paid or less than nothing', () => {
    expect(refund(1900, start + 60 * DAY)).toEqual({ amount: 0, daysUsed: 31, daysInPeriod: 31 });
    expect(refund(1900, start - DAY)).toMatchObject({ amount: 1900, daysUsed: 0 });
    expect(refund(0, start + DAY)).toEqual({ amount: 0, daysUsed: 0, daysInPeriod: 31 });
    expect(refund(-5, start)).toMatchObject({ amount: 0 });
    // A broken period refunds what was paid rather than dividing by zero.
    expect(refund(1900, start, start)).toEqual({ amount: 1900, daysUsed: 0, daysInPeriod: 0 });
  });
});

describe('withdrawal form input', () => {
  it('trims the name and falls back to the sign-in email', () => {
    expect(withdrawalInput({ name: '  Ana   Popescu ' }, 'ana@example.com')).toEqual({ name: 'Ana Popescu', email: 'ana@example.com' });
    expect(withdrawalInput({ name: 'Ana', email: ' other@example.com ' }, 'ana@example.com')).toEqual({ name: 'Ana', email: 'other@example.com' });
  });

  it('asks for a name and a valid email', () => {
    expect(withdrawalInput({}, 'a@b.co')).toEqual({ error: 'name_required' });
    expect(withdrawalInput({ name: '   ' }, 'a@b.co')).toEqual({ error: 'name_required' });
    expect(withdrawalInput({ name: 'x'.repeat(201) }, 'a@b.co')).toEqual({ error: 'name_required' });
    expect(withdrawalInput({ name: 'Ana', email: 'nope' }, 'a@b.co')).toEqual({ error: 'email_invalid' });
    expect(withdrawalInput({ name: 'Ana' }, null)).toEqual({ error: 'email_invalid' });
  });
});
