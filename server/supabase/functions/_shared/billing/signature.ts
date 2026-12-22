// Generated from packages/billing/src/signature.ts by scripts/vendor-server-modules.mjs. Do not edit: change the package and re-run it.
/**
 * Stripe webhook signatures with Web Crypto (Deno, Node 20+, browsers): no Stripe SDK.
 *
 * Stripe sends `Stripe-Signature: t=<unix seconds>,v1=<hex HMAC-SHA256>[,v1=…]`; the signed
 * payload is `<t>.<raw body>` and the key is the endpoint's signing secret (`whsec_…`).
 * https://docs.stripe.com/webhooks#verify-manually
 */

export class SignatureError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SignatureError';
  }
}

/** Stripe's default tolerance: events older than five minutes are refused (replay protection). */
export const DEFAULT_TOLERANCE_SECONDS = 300;

const encoder = new TextEncoder();

async function hmacHex(secret: string, payload: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = await crypto.subtle.sign('HMAC', key, encoder.encode(payload));
  return Array.from(new Uint8Array(mac), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Constant-time comparison of two hex strings. */
function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export function parseSignatureHeader(header: string | null | undefined): { timestamp: number; signatures: string[] } {
  if (!header) throw new SignatureError('missing Stripe-Signature header');
  let timestamp = NaN;
  const signatures: string[] = [];
  for (const part of header.split(',')) {
    const [k, v] = part.split('=', 2).map((s) => s.trim());
    if (k === 't') timestamp = Number(v);
    else if (k === 'v1' && v) signatures.push(v.toLowerCase());
  }
  if (!Number.isInteger(timestamp)) throw new SignatureError('signature header has no timestamp');
  if (!signatures.length) throw new SignatureError('signature header has no v1 signature');
  return { timestamp, signatures };
}

/**
 * Verifies the raw body against the header. Throws SignatureError; returns the parsed JSON.
 * Pass the body exactly as received (a re-serialised object will not match).
 */
export async function verifyStripeSignature(
  rawBody: string,
  header: string | null | undefined,
  secret: string,
  { toleranceSeconds = DEFAULT_TOLERANCE_SECONDS, now = Date.now() }: { toleranceSeconds?: number; now?: number } = {},
): Promise<unknown> {
  if (!secret) throw new SignatureError('no webhook secret configured');
  const { timestamp, signatures } = parseSignatureHeader(header);
  if (toleranceSeconds > 0 && Math.abs(now / 1000 - timestamp) > toleranceSeconds) {
    throw new SignatureError('signature timestamp outside the tolerance');
  }
  const expected = await hmacHex(secret, `${timestamp}.${rawBody}`);
  if (!signatures.some((s) => safeEqual(s, expected))) throw new SignatureError('signature does not match');
  try {
    return JSON.parse(rawBody);
  } catch {
    throw new SignatureError('body is not JSON');
  }
}

/** The header Stripe would send for `rawBody` (tests, the fake provider, local replays). */
export async function signStripePayload(rawBody: string, secret: string, timestamp = Math.floor(Date.now() / 1000)): Promise<string> {
  return `t=${timestamp},v1=${await hmacHex(secret, `${timestamp}.${rawBody}`)}`;
}
