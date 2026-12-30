import { describe, expect, it } from 'vitest';
import {
  LIMITS,
  LimitError,
  MAX_ATTACHMENT_BYTES,
  MAX_MESSAGE,
  base64Bytes,
  checksFor,
  clientIp,
  hashIp,
  readLimited,
  sniffImage,
  validateReport,
} from '../../../server/supabase/functions/platform-api/limits';

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]).toString('base64');
const report = (over: Record<string, unknown> = {}) => ({
  id: 'report-0001',
  kind: 'bug',
  message: 'The export button does nothing',
  email: null,
  context: { screen: 'export' },
  attachments: [{ filename: 's.png', contentType: 'image/png', data: PNG }],
  app: { id: 'demo', platform: 'ios', version: '1.0.0', installSource: 'testflight' },
  ...over,
});
const statusOf = (fn: () => unknown) => {
  try {
    fn();
    return 'ok';
  } catch (err) {
    return err instanceof LimitError ? err.status : 'other';
  }
};

describe('platform-api report limits', () => {
  it('accepts what the SDK sends', () => {
    expect(statusOf(() => validateReport(report()))).toBe('ok');
    expect(statusOf(() => validateReport(report({ attachments: [] })))).toBe('ok');
    expect(
      statusOf(() => validateReport(report({ attachments: [{ filename: 'a.jpg', contentType: 'image/jpeg', data: null, url: 'https://x.test/a.jpg' }] }))),
    ).toBe('ok');
  });

  it('answers 400 for malformed fields', () => {
    expect(statusOf(() => validateReport(report({ id: 'short' })))).toBe(400);
    expect(statusOf(() => validateReport(report({ message: '   ' })))).toBe(400);
    expect(statusOf(() => validateReport(report({ kind: 'spam' })))).toBe(400);
    expect(statusOf(() => validateReport(report({ email: 'x'.repeat(400) })))).toBe(400);
    expect(statusOf(() => validateReport(report({ attachments: [{ contentType: 'image/png', url: 'http://x.test/a.png' }] })))).toBe(400);
  });

  it('answers 413 for too much', () => {
    expect(statusOf(() => validateReport(report({ message: 'x'.repeat(MAX_MESSAGE) })))).toBe('ok');
    expect(statusOf(() => validateReport(report({ message: 'x'.repeat(MAX_MESSAGE + 1) })))).toBe(413);
    const four = Array.from({ length: 4 }, () => ({ contentType: 'image/png', data: PNG }));
    expect(statusOf(() => validateReport(report({ attachments: four })))).toBe(413);
    const big = 'A'.repeat(Math.ceil(((MAX_ATTACHMENT_BYTES + 3) * 4) / 3));
    expect(statusOf(() => validateReport(report({ attachments: [{ contentType: 'image/png', data: big }] })))).toBe(413);
    expect(statusOf(() => validateReport(report({ context: { blob: 'x'.repeat(17_000) } })))).toBe(413);
  });

  it('takes images only', () => {
    expect(statusOf(() => validateReport(report({ attachments: [{ contentType: 'application/pdf', data: PNG }] })))).toBe(415);
    expect(statusOf(() => validateReport(report({ attachments: [{ contentType: 'image/svg+xml', data: PNG }] })))).toBe(415);
    expect(sniffImage(Buffer.from(PNG, 'base64'))).toBe('image/png');
    expect(sniffImage(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg');
    expect(sniffImage(new TextEncoder().encode('RIFF\0\0\0\0WEBPVP8 '))).toBe('image/webp');
    expect(sniffImage(new TextEncoder().encode('<svg onload=alert(1)>'))).toBeNull();
  });

  it('measures base64 without decoding', () => {
    expect(base64Bytes(Buffer.from('hello').toString('base64'))).toBe(5);
    expect(base64Bytes(Buffer.from('hello!').toString('base64'))).toBe(6);
  });
});

describe('platform-api rate limits', () => {
  it('counts a report per key, install and IP', () => {
    const checks = checksFor('report', 'ipk_x', { install: 'install-1', ip: 'abc' });
    expect(checks.map((c) => c.bucket)).toEqual(['report:key:ipk_x', 'report:install:ipk_x:install-1', 'report:ip:abc']);
    expect(checks[1]).toMatchObject(LIMITS.report.install!);
  });

  it('skips what it does not know, and counts replies per thread', () => {
    expect(checksFor('check-in', 'ipk_x', {}).map((c) => c.bucket)).toEqual(['check-in:key:ipk_x']);
    expect(checksFor('reply', 'ipk_x', { token: 't', install: 'ignored' }).map((c) => c.bucket)).toEqual([
      'reply:key:ipk_x',
      'reply:token:t',
    ]);
  });

  it('keeps per-install limits above what a real app sends and buckets short', () => {
    expect(LIMITS['check-in'].install!.limit).toBeGreaterThanOrEqual(30);
    expect(LIMITS.report.install!.limit).toBeGreaterThanOrEqual(5);
    const longest = checksFor('check-in', `ipk_${'0'.repeat(36)}`, { install: 'i'.repeat(64), ip: 'f'.repeat(24) });
    for (const c of longest) expect(c.bucket.length).toBeLessThanOrEqual(200);
  });

  it('reads the client IP and never keeps it in the clear', async () => {
    expect(clientIp(new Headers({ 'x-forwarded-for': '203.0.113.7, 10.0.0.1' }))).toBe('203.0.113.7');
    expect(clientIp(new Headers({ 'cf-connecting-ip': '198.51.100.2', 'x-forwarded-for': '10.0.0.1' }))).toBe('198.51.100.2');
    expect(clientIp(new Headers())).toBeNull();
    // Behind the api.iautilabs.com proxy: the forwarded IP counts only with the right secret.
    const proxied = { 'cf-connecting-ip': '76.76.21.1', 'x-iauti-client-ip': '203.0.113.9', 'x-iauti-proxy-secret': 's3cret' };
    expect(clientIp(new Headers(proxied), 's3cret')).toBe('203.0.113.9');
    expect(clientIp(new Headers({ ...proxied, 'x-iauti-proxy-secret': 'guess' }), 's3cret')).toBe('76.76.21.1');
    expect(clientIp(new Headers(proxied), null)).toBe('76.76.21.1');
    expect(clientIp(new Headers({ 'cf-connecting-ip': '76.76.21.1', 'x-iauti-proxy-secret': 's3cret' }), 's3cret')).toBe('76.76.21.1');
    const tag = await hashIp('203.0.113.7', 'salt');
    expect(tag).toMatch(/^[0-9a-f]{24}$/);
    expect(tag).not.toContain('203');
    expect(await hashIp('203.0.113.7', 'other')).not.toBe(tag);
  });
});

describe('platform-api body limit', () => {
  it('stops reading past the limit', async () => {
    await expect(readLimited(new Request('https://x.test', { method: 'POST', body: 'x'.repeat(10) }), 100)).resolves.toBe('x'.repeat(10));
    await expect(readLimited(new Request('https://x.test', { method: 'POST', body: 'x'.repeat(101) }), 100)).rejects.toMatchObject({ status: 413 });
  });
});
