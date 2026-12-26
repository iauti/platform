import type { Fetch, Outgoing, Recipient } from '../src';

export const HEX = 'a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90';

export function recipient(over: Partial<Recipient> = {}): Recipient {
  return {
    installId: 'install-0001',
    installHash: 'f'.repeat(64),
    userId: null,
    pushToken: HEX,
    tokenType: 'apns',
    platform: 'ios',
    version: '1.0.0',
    target: '2.0.0',
    storeUrl: 'https://apps.apple.com/app/id1',
    locale: 'de-AT',
    installSource: 'appstore',
    provider: 'apns',
    ...over,
  };
}

export const outgoing = (r: Recipient, title = 'Update', body = 'Please update.'): Outgoing => ({
  recipient: r,
  text: { title, body },
  data: { iauti: { type: 'update', ...(r.target ? { target: r.target } : {}), ...(r.storeUrl ? { storeUrl: r.storeUrl } : {}) } },
});

export interface Call {
  url: string;
  init: RequestInit;
  body: string;
}

/** A fetch that records calls and answers with `respond`. */
export function fakeFetch(respond: (call: Call) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const fetch: Fetch = async (url, init = {}) => {
    const call = { url: String(url), init, body: typeof init.body === 'string' ? init.body : String(init.body ?? '') };
    calls.push(call);
    return respond(call);
  };
  return { fetch, calls };
}

export const header = (c: Call, name: string) => (c.init.headers as Record<string, string>)[name];

/** A fresh PKCS#8 PEM and the matching public key, for signing tests. */
export async function keyPair(kind: 'ec' | 'rsa') {
  const algo =
    kind === 'ec'
      ? { name: 'ECDSA', namedCurve: 'P-256' }
      : { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' };
  const pair = (await crypto.subtle.generateKey(algo, true, ['sign', 'verify'])) as CryptoKeyPair;
  const der = new Uint8Array(await crypto.subtle.exportKey('pkcs8', pair.privateKey));
  const b64 = Buffer.from(der).toString('base64').replace(/(.{64})/g, '$1\n');
  const label = 'PRIVATE KEY';
  return { pem: `-----BEGIN ${label}-----\n${b64}\n-----END ${label}-----\n`, publicKey: pair.publicKey };
}

export async function verifyJwt(jwt: string, key: CryptoKey, alg: 'ES256' | 'RS256') {
  const [h, c, s] = jwt.split('.');
  const sig = Buffer.from(s!.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
  const algorithm = alg === 'ES256' ? { name: 'ECDSA', hash: 'SHA-256' } : { name: 'RSASSA-PKCS1-v1_5' };
  const ok = await crypto.subtle.verify(algorithm, key, sig, new TextEncoder().encode(`${h}.${c}`));
  const decode = (p: string) => JSON.parse(Buffer.from(p.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
  return { ok, header: decode(h!), claims: decode(c!) };
}
