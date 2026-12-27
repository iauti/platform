// Generated from packages/push/src/apns.ts by scripts/vendor-server-modules.mjs. Do not edit: change the package and re-run it.
/**
 * Direct APNs with token-based auth (a `.p8` key): one HTTP/2 request per device. Installs from
 * the App Store and TestFlight go to the production host, `dev` builds to the sandbox. 410
 * (Unregistered) and 400 BadDeviceToken mean the token is dead.
 */
import type { ApnsSecret } from './credentials.ts';
import { importP8, signJwt } from './crypto.ts';
import type { DeliveryResult, Fetch, Outgoing, Sender } from './types.ts';
import { networkCode, pool, timeout } from './pool.ts';

export const APNS_PRODUCTION = 'https://api.push.apple.com';
export const APNS_SANDBOX = 'https://api.sandbox.push.apple.com';

/** dev builds talk to the sandbox; everything else (appstore, testflight, unknown) to production. */
export const apnsHost = (installSource: string | null) => (installSource === 'dev' ? APNS_SANDBOX : APNS_PRODUCTION);

const DEAD = new Set(['BadDeviceToken', 'Unregistered', 'DeviceTokenNotForTopic']);

export function apnsSender(secret: ApnsSecret, { fetch, now = () => Date.now(), concurrency = 20 }: { fetch: Fetch; now?: () => number; concurrency?: number }): Sender {
  let jwt: { token: Promise<string>; at: number } | null = null;
  let key: Promise<CryptoKey> | null = null;
  // Apple accepts a token for an hour and refuses refreshing it more than every 20 minutes, so a
  // batch shares one (the promise is cached: parallel requests do not each sign a new one).
  function bearer(): Promise<string> {
    if (jwt && now() - jwt.at < 40 * 60_000) return jwt.token;
    key ??= importP8(secret.p8);
    const iat = Math.floor(now() / 1000);
    const token = key.then((k) => signJwt('ES256', k, { kid: secret.keyId }, { iss: secret.teamId, iat }));
    jwt = { token, at: now() };
    token.catch(() => {
      jwt = null;
      key = null;
    });
    return token;
  }

  async function one(o: Outgoing): Promise<DeliveryResult> {
    const id = o.recipient.installId;
    // The data goes at the top (APNs `userInfo`, what native apps read) and again under `body`:
    // expo-notifications takes a remote notification's `data` only from `userInfo.body`, so
    // without it an Expo app's tap handler gets nothing to open the store with.
    const body = JSON.stringify({ aps: { alert: { title: o.text.title, body: o.text.body }, sound: 'default' }, ...o.data, body: o.data });
    let res: Response;
    try {
      res = await fetch(`${apnsHost(o.recipient.installSource)}/3/device/${encodeURIComponent(o.recipient.pushToken)}`, {
        method: 'POST',
        headers: {
          authorization: `bearer ${await bearer()}`,
          'apns-topic': secret.bundleId,
          'apns-push-type': 'alert',
          'apns-priority': '10',
          'apns-collapse-id': 'iauti-update',
          'apns-expiration': String(Math.floor(now() / 1000) + 3 * 86_400),
          'content-type': 'application/json',
        },
        body,
        signal: timeout(15_000),
      });
    } catch (err) {
      return { installId: id, status: 'failed', error: networkCode(err) };
    }
    if (res.status === 200) return { installId: id, status: 'sent' };
    const reason = String(((await res.json().catch(() => ({}))) as { reason?: unknown }).reason ?? '');
    if (res.status === 410 || (res.status === 400 && DEAD.has(reason))) return { installId: id, status: 'invalid', error: reason || String(res.status) };
    if (res.status === 403 && /Token/.test(reason)) jwt = null;
    return { installId: id, status: 'failed', error: (reason || String(res.status)).slice(0, 64) };
  }

  return { provider: 'apns', send: (batch) => pool(batch, concurrency, one) };
}
