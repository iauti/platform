// Generated from packages/push/src/crypto.ts by scripts/vendor-server-modules.mjs. Do not edit: change the package and re-run it.
/**
 * WebCrypto only (Deno and Node 20+ alike): credentials encrypted at rest with AES-256-GCM, the
 * webhook signature (HMAC-SHA256), and JWTs for APNs (ES256, a `.p8` key) and Google OAuth
 * (RS256, a service account key).
 */

const enc = new TextEncoder();
const dec = new TextDecoder();

export function base64(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}
export function fromBase64(text: string): Uint8Array {
  const s = atob(text.replace(/-/g, '+').replace(/_/g, '/').replace(/\s+/g, ''));
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
export const base64url = (bytes: Uint8Array) => base64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
const buf = (bytes: Uint8Array): ArrayBuffer => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;

export function randomHex(bytes: number): string {
  return hex(crypto.getRandomValues(new Uint8Array(bytes)));
}

// ── secrets at rest ─────────────────────────────────────────────────────────────────────

/** The key from PUSH_SECRETS_KEY: 32 random bytes, base64. Anything else is refused. */
export async function secretsKey(base64Key: string): Promise<CryptoKey> {
  const raw = fromBase64(base64Key.trim());
  if (raw.length !== 32) throw new Error('PUSH_SECRETS_KEY must be 32 bytes, base64');
  return crypto.subtle.importKey('raw', buf(raw), 'AES-GCM', false, ['encrypt', 'decrypt']);
}

/** `v1.<iv>.<ciphertext>`, both base64. The provider name is bound in as additional data. */
export async function encryptSecret(key: CryptoKey, plaintext: string, context: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(context) }, key, enc.encode(plaintext)));
  return `v1.${base64(iv)}.${base64(ct)}`;
}

export async function decryptSecret(key: CryptoKey, sealed: string, context: string): Promise<string> {
  const [v, iv, ct] = sealed.split('.');
  if (v !== 'v1' || !iv || !ct) throw new Error('unknown secret format');
  const out = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: buf(fromBase64(iv)), additionalData: enc.encode(context) }, key, buf(fromBase64(ct)));
  return dec.decode(out);
}

// ── webhook signature ───────────────────────────────────────────────────────────────────

/** Lowercase hex HMAC-SHA256 of `body` with `secret`: the `x-iauti-signature: sha256=<hex>` value. */
export async function hmacSha256Hex(secret: string, body: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(body))));
}

// ── keys and JWTs ───────────────────────────────────────────────────────────────────────

function pemBody(pem: string): Uint8Array {
  const body = pem.replace(/-----BEGIN [^-]+-----/, '').replace(/-----END [^-]+-----/, '').replace(/\\n/g, '').replace(/\s+/g, '');
  if (!body) throw new Error('empty key');
  return fromBase64(body);
}

/** An APNs auth key (`AuthKey_XXXXXXXXXX.p8`, PKCS#8 P-256). */
export async function importP8(pem: string): Promise<CryptoKey> {
  return crypto.subtle.importKey('pkcs8', buf(pemBody(pem)), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
}

/** A Google service account's `private_key` (PKCS#8 RSA). */
export async function importRsaPem(pem: string): Promise<CryptoKey> {
  return crypto.subtle.importKey('pkcs8', buf(pemBody(pem)), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
}

/** A compact JWS. ES256 signatures from WebCrypto are already r‖s, as JWS wants. */
export async function signJwt(alg: 'ES256' | 'RS256', key: CryptoKey, header: Record<string, unknown>, claims: Record<string, unknown>): Promise<string> {
  const input = `${base64url(enc.encode(JSON.stringify({ alg, typ: 'JWT', ...header })))}.${base64url(enc.encode(JSON.stringify(claims)))}`;
  const algorithm = alg === 'ES256' ? { name: 'ECDSA', hash: 'SHA-256' } : { name: 'RSASSA-PKCS1-v1_5' };
  const sig = new Uint8Array(await crypto.subtle.sign(algorithm, key, enc.encode(input)));
  return `${input}.${base64url(sig)}`;
}

/** Constant-time string comparison (the cron secret). */
export function sameSecret(a: string, b: string): boolean {
  const x = enc.encode(a);
  const y = enc.encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0 && x.length > 0;
}
