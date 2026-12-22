import { describe, expect, it } from 'vitest';
import { SignatureError, parseSignatureHeader, signStripePayload, verifyStripeSignature } from '../src';

// A fixture computed independently (openssl):
//   printf '%s' '1766400000.{"id":"evt_1","object":"event"}' | openssl dgst -sha256 -hmac whsec_fixture
const BODY = '{"id":"evt_1","object":"event"}';
const SECRET = 'whsec_fixture';
const T = 1766400000;
const NOW = T * 1000 + 10_000;

describe('stripe webhook signature', () => {
  it('matches an independently computed HMAC-SHA256', async () => {
    const header = await signStripePayload(BODY, SECRET, T);
    expect(header).toBe(`t=${T},v1=${FIXTURE_V1}`);
    expect(await verifyStripeSignature(BODY, header, SECRET, { now: NOW })).toEqual({ id: 'evt_1', object: 'event' });
  });
  it('accepts any of several v1 signatures (secret rotation)', async () => {
    const header = `t=${T},v1=${'0'.repeat(64)},v1=${FIXTURE_V1},v0=ignored`;
    await expect(verifyStripeSignature(BODY, header, SECRET, { now: NOW })).resolves.toBeTruthy();
  });
  it('refuses a changed body, a wrong secret, a missing header and an old timestamp', async () => {
    const header = `t=${T},v1=${FIXTURE_V1}`;
    await expect(verifyStripeSignature(BODY.replace('evt_1', 'evt_2'), header, SECRET, { now: NOW })).rejects.toBeInstanceOf(SignatureError);
    await expect(verifyStripeSignature(BODY, header, 'whsec_other', { now: NOW })).rejects.toThrow(/does not match/);
    await expect(verifyStripeSignature(BODY, null, SECRET, { now: NOW })).rejects.toThrow(/missing/);
    await expect(verifyStripeSignature(BODY, header, SECRET, { now: NOW + 301_000 })).rejects.toThrow(/tolerance/);
    await expect(verifyStripeSignature(BODY, header, '', { now: NOW })).rejects.toThrow(/no webhook secret/);
  });
  it('parses the header', () => {
    expect(parseSignatureHeader('t=1, v1=AB ,v1=cd')).toEqual({ timestamp: 1, signatures: ['ab', 'cd'] });
    expect(() => parseSignatureHeader('v1=ab')).toThrow(/timestamp/);
    expect(() => parseSignatureHeader('t=1')).toThrow(/v1/);
  });
});

const FIXTURE_V1 = '420a2e0637953314a3c0d46c07e3ce523cf921b3ae65543c4e2d919f47975f0e';
