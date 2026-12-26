// Generated from packages/push/src/fcm.ts by scripts/vendor-server-modules.mjs. Do not edit: change the package and re-run it.
/**
 * FCM HTTP v1 with a service account: an OAuth access token from a JWT signed here (RS256,
 * WebCrypto), then one request per device. UNREGISTERED (404) means the token is dead. Data values
 * must be strings, so `iauti` goes as a JSON string (spec §13.3).
 */
import type { FcmSecret } from './credentials.ts';
import { importRsaPem, signJwt } from './crypto.ts';
import type { DeliveryResult, Fetch, Outgoing, Sender } from './types.ts';
import { networkCode, pool, timeout } from './pool.ts';

export const FCM_SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';

export function fcmSender(secret: FcmSecret, { fetch, now = () => Date.now(), concurrency = 20 }: { fetch: Fetch; now?: () => number; concurrency?: number }): Sender {
  let access: Promise<{ token: string; until: number }> | null = null;

  async function fetchToken(): Promise<{ token: string; until: number }> {
    const iat = Math.floor(now() / 1000);
    const assertion = await signJwt('RS256', await importRsaPem(secret.privateKey), {}, {
      iss: secret.clientEmail,
      scope: FCM_SCOPE,
      aud: secret.tokenUri,
      iat,
      exp: iat + 3600,
    });
    const res = await fetch(secret.tokenUri, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }).toString(),
      signal: timeout(15_000),
    });
    const json = (await res.json().catch(() => ({}))) as { access_token?: unknown; expires_in?: unknown };
    if (!res.ok || typeof json.access_token !== 'string') throw Object.assign(new Error('fcm oauth'), { code: `oauth_${res.status}` });
    return { token: json.access_token, until: now() + Math.max(60, Number(json.expires_in) || 3600) * 1000 - 120_000 };
  }

  async function token(): Promise<string> {
    if (access) {
      const t = await access.catch(() => null);
      if (t && t.until > now()) return t.token;
    }
    access = fetchToken();
    access.catch(() => {
      access = null;
    });
    return (await access).token;
  }

  async function one(o: Outgoing, bearer: string): Promise<DeliveryResult> {
    const id = o.recipient.installId;
    const message = {
      token: o.recipient.pushToken,
      notification: { title: o.text.title, body: o.text.body },
      data: { iauti: JSON.stringify(o.data.iauti) },
      android: { priority: 'high', collapse_key: 'iauti-update', ttl: `${3 * 86_400}s` },
      apns: { headers: { 'apns-collapse-id': 'iauti-update' }, payload: { iauti: o.data.iauti } },
    };
    let res: Response;
    try {
      res = await fetch(`https://fcm.googleapis.com/v1/projects/${encodeURIComponent(secret.projectId)}/messages:send`, {
        method: 'POST',
        headers: { authorization: `Bearer ${bearer}`, 'content-type': 'application/json' },
        body: JSON.stringify({ message }),
        signal: timeout(15_000),
      });
    } catch (err) {
      return { installId: id, status: 'failed', error: networkCode(err) };
    }
    if (res.ok) return { installId: id, status: 'sent' };
    const json = (await res.json().catch(() => ({}))) as { error?: { status?: string; details?: { errorCode?: string }[] } };
    const code = json.error?.details?.find((d) => d.errorCode)?.errorCode ?? json.error?.status ?? String(res.status);
    if (code === 'UNREGISTERED' || (res.status === 404 && code === 'NOT_FOUND')) return { installId: id, status: 'invalid', error: code };
    return { installId: id, status: 'failed', error: code.slice(0, 64) };
  }

  return {
    provider: 'fcm',
    async send(batch) {
      const bearer = await token();
      return pool(batch, concurrency, (o) => one(o, bearer));
    },
  };
}
