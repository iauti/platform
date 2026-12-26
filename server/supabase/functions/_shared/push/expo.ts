// Generated from packages/push/src/expo.ts by scripts/vendor-server-modules.mjs. Do not edit: change the package and re-run it.
/**
 * The Expo push service for `ExponentPushToken[…]` tokens: up to 100 messages per request, one
 * ticket per message. DeviceNotRegistered means the token is dead. An access token is sent when
 * the project turned on Expo's enhanced push security.
 */
import type { ExpoSecret } from './credentials.ts';
import type { DeliveryResult, Fetch, Outgoing, Sender } from './types.ts';
import { all, chunks, networkCode, timeout } from './pool.ts';

export const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';

export function expoSender(secret: ExpoSecret, { fetch }: { fetch: Fetch }): Sender {
  async function chunk(batch: Outgoing[]): Promise<DeliveryResult[]> {
    let res: Response;
    try {
      res = await fetch(EXPO_PUSH_URL, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json',
          ...(secret.accessToken ? { authorization: `Bearer ${secret.accessToken}` } : {}),
        },
        body: JSON.stringify(
          batch.map((o) => ({ to: o.recipient.pushToken, title: o.text.title, body: o.text.body, data: o.data, sound: 'default', priority: 'high', ttl: 3 * 86_400 })),
        ),
        signal: timeout(20_000),
      });
    } catch (err) {
      return all(batch, 'failed', networkCode(err));
    }
    const json = (await res.json().catch(() => ({}))) as { data?: { status?: string; details?: { error?: string } }[] };
    if (!res.ok || !Array.isArray(json.data)) return all(batch, 'failed', String(res.status));
    return batch.map((o, i) => {
      const t = json.data![i];
      if (t?.status === 'ok') return { installId: o.recipient.installId, status: 'sent' as const };
      const code = t?.details?.error ?? 'error';
      return { installId: o.recipient.installId, status: code === 'DeviceNotRegistered' ? ('invalid' as const) : ('failed' as const), error: code.slice(0, 64) };
    });
  }
  return {
    provider: 'expo',
    async send(batch) {
      const out: DeliveryResult[] = [];
      for (const c of chunks(batch, 100)) out.push(...(await chunk(c)));
      return out;
    },
  };
}
