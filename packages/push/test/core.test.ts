import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_TEXT,
  decryptSecret,
  encryptSecret,
  hmacSha256Hex,
  importP8,
  importRsaPem,
  inferTokenType,
  messageFromManifest,
  messageProblem,
  pickText,
  plainText,
  sameSecret,
  secretsKey,
  signJwt,
  updatePayload,
} from '../src';
import { keyPair, verifyJwt } from './support';

const push = JSON.parse(readFileSync(fileURLToPath(new URL('../../../spec/conformance/push.json', import.meta.url)), 'utf8'));

describe('token type (spec §13.1)', () => {
  for (const c of push.tokenType) it(c.name, () => expect(inferTokenType(c.token, c.platform, c.pushTokenType)).toBe(c.expect));
});

describe('text and payload', () => {
  it('the manifest message becomes push text: markdown as plain, gaps from the default', () => {
    expect(messageFromManifest({ en: { title: 'New **version**', body: 'See [notes](https://x.y).\n\n- faster\n- fixes' }, de: { body: 'Bitte aktualisieren.' }, 'bad key': { title: 'x' }, fr: {} })).toEqual({
      en: { title: 'New version', body: 'See notes.\n\n• faster\n• fixes' },
      de: { title: DEFAULT_TEXT.title, body: 'Bitte aktualisieren.' },
    });
    expect(messageFromManifest(undefined)).toEqual({ en: DEFAULT_TEXT });
    expect(messageFromManifest({ en: { title: 'x'.repeat(100) } }).en!.title).toHaveLength(80);
    expect(plainText('snake_case and \\*literal\\*')).toBe('snake_case and *literal*');
  });

  it('picks the install’s locale by spec §10', () => {
    const m = { en: { title: 'E', body: 'e' }, de: { title: 'D', body: 'd' }, 'pt-BR': { title: 'P', body: 'p' } };
    expect(pickText(m, 'de-AT').title).toBe('D');
    expect(pickText(m, 'pt-br').title).toBe('P');
    expect(pickText(m, 'ru').title).toBe('E');
    expect(pickText(m, null).title).toBe('E');
    expect(pickText({ ro: { title: 'R', body: 'r' } }, 'fr').title).toBe('R');
  });

  it('checks messages like the database does', () => {
    expect(messageProblem({ en: { title: 'Update', body: 'Now.' } })).toBeNull();
    expect(messageProblem({})).toBe('message.locales');
    expect(messageProblem({ en: { title: '', body: 'x' } })).toBe('message.text');
    expect(messageProblem({ en: { title: 'x', body: 'y'.repeat(241) } })).toBe('message.text');
    expect(messageProblem({ 'e n': { title: 'x', body: 'y' } })).toBe('message.locale');
    expect(messageProblem([])).toBe('message');
  });

  it('every push carries the same data (spec §13.3)', () => {
    expect(updatePayload('1.3.0', 'https://s')).toEqual({ iauti: { type: 'update', target: '1.3.0', storeUrl: 'https://s' } });
    expect(updatePayload(null, undefined)).toEqual({ iauti: { type: 'update' } });
  });
});

describe('crypto', () => {
  const rawKey = Buffer.alloc(32, 7).toString('base64');

  it('seals credentials with AES-GCM, bound to their project and provider', async () => {
    const key = await secretsKey(rawKey);
    const sealed = await encryptSecret(key, '{"p8":"secret"}', 'push:p1:apns');
    expect(sealed).toMatch(/^v1\.[A-Za-z0-9+/=]+\.[A-Za-z0-9+/=]+$/);
    expect(sealed).not.toContain('secret');
    expect(await decryptSecret(key, sealed, 'push:p1:apns')).toBe('{"p8":"secret"}');
    await expect(decryptSecret(key, sealed, 'push:p2:apns')).rejects.toThrow();
    await expect(decryptSecret(await secretsKey(Buffer.alloc(32, 8).toString('base64')), sealed, 'push:p1:apns')).rejects.toThrow();
    await expect(secretsKey('c2hvcnQ=')).rejects.toThrow(/32 bytes/);
  });

  it('HMAC-SHA256 (RFC 4231 case 2)', async () => {
    expect(await hmacSha256Hex('Jefe', 'what do ya want for nothing?')).toBe('5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843');
  });

  it('ES256 and RS256 JWTs verify with the public key', async () => {
    const ec = await keyPair('ec');
    const es = await signJwt('ES256', await importP8(ec.pem), { kid: 'KEY1234567' }, { iss: 'TEAM123456', iat: 1 });
    expect(await verifyJwt(es, ec.publicKey, 'ES256')).toEqual({ ok: true, header: { alg: 'ES256', typ: 'JWT', kid: 'KEY1234567' }, claims: { iss: 'TEAM123456', iat: 1 } });
    const rsa = await keyPair('rsa');
    const rs = await signJwt('RS256', await importRsaPem(rsa.pem.replace(/\n/g, '\\n')), {}, { iss: 'a@b' });
    expect((await verifyJwt(rs, rsa.publicKey, 'RS256')).ok).toBe(true);
  });

  it('compares secrets in constant time', () => {
    expect(sameSecret('abc', 'abc')).toBe(true);
    expect(sameSecret('abc', 'abd')).toBe(false);
    expect(sameSecret('', '')).toBe(false);
  });
});
