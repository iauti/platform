// Generated from packages/push/src/onesignal.ts by scripts/vendor-server-modules.mjs. Do not edit: change the package and re-run it.
/**
 * Bring your own provider, OneSignal: targets the customer's users by `external_id = userId`, and
 * installs without a user id by their push token (OneSignal's token targeting). Recipients with
 * the same text and store link share one notification. OneSignal reports aliases it does not
 * know; those count as failed (`not_subscribed`). Tokens are never marked invalid here: they
 * belong to the customer's OneSignal app.
 */
import type { OneSignalSecret } from './credentials.ts';
import type { DeliveryResult, Fetch, Outgoing, Sender } from './types.ts';
import { all, chunks, networkCode, timeout } from './pool.ts';

export const ONESIGNAL_URL = 'https://api.onesignal.com/notifications?c=push';

export function oneSignalSender(secret: OneSignalSecret, { fetch }: { fetch: Fetch }): Sender {
  async function post(group: Outgoing[], target: Record<string, unknown>): Promise<{ ok: boolean; status: number; invalidAliases: Set<string>; allUnsubscribed: boolean }> {
    const first = group[0]!;
    const res = await fetch(ONESIGNAL_URL, {
      method: 'POST',
      headers: { authorization: `Key ${secret.restApiKey}`, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        app_id: secret.appId,
        target_channel: 'push',
        ...target,
        headings: { en: first.text.title },
        contents: { en: first.text.body },
        data: first.data,
        collapse_id: 'iauti-update',
      }),
      signal: timeout(20_000),
    });
    const json = (await res.json().catch(() => ({}))) as { errors?: unknown };
    const errors = json.errors;
    const invalid = new Set<string>(
      errors && typeof errors === 'object' && !Array.isArray(errors)
        ? (((errors as { invalid_aliases?: { external_id?: unknown } }).invalid_aliases?.external_id as string[] | undefined) ?? [])
        : [],
    );
    const allUnsubscribed = Array.isArray(errors) && errors.some((e) => typeof e === 'string' && /not subscribed/i.test(e));
    return { ok: res.ok, status: res.status, invalidAliases: invalid, allUnsubscribed };
  }

  async function group(items: Outgoing[]): Promise<DeliveryResult[]> {
    const out: DeliveryResult[] = [];
    const byUser = items.filter((o) => o.recipient.userId);
    const byToken = items.filter((o) => !o.recipient.userId);
    for (const c of chunks(byUser, 2000)) {
      try {
        const r = await post(c, { include_aliases: { external_id: [...new Set(c.map((o) => o.recipient.userId!))] } });
        if (!r.ok || r.allUnsubscribed) out.push(...all(c, 'failed', r.ok ? 'not_subscribed' : String(r.status)));
        else for (const o of c) out.push(r.invalidAliases.has(o.recipient.userId!) ? { installId: o.recipient.installId, status: 'failed', error: 'not_subscribed' } : { installId: o.recipient.installId, status: 'sent' });
      } catch (err) {
        out.push(...all(c, 'failed', networkCode(err)));
      }
    }
    for (const c of chunks(byToken, 2000)) {
      const ios = c.filter((o) => o.recipient.tokenType === 'apns').map((o) => o.recipient.pushToken);
      const android = c.filter((o) => o.recipient.tokenType === 'fcm').map((o) => o.recipient.pushToken);
      const skipped = c.filter((o) => o.recipient.tokenType === 'expo');
      out.push(...all(skipped, 'failed', 'needs_user_id'));
      const sendable = c.filter((o) => o.recipient.tokenType !== 'expo');
      if (!sendable.length) continue;
      try {
        const r = await post(sendable, { ...(ios.length ? { include_ios_tokens: ios } : {}), ...(android.length ? { include_android_reg_ids: android } : {}) });
        out.push(...all(sendable, r.ok && !r.allUnsubscribed ? 'sent' : 'failed', r.ok ? (r.allUnsubscribed ? 'not_subscribed' : undefined) : String(r.status)));
      } catch (err) {
        out.push(...all(sendable, 'failed', networkCode(err)));
      }
    }
    return out;
  }

  return {
    provider: 'onesignal',
    async send(batch) {
      const groups = new Map<string, Outgoing[]>();
      for (const o of batch) {
        const k = JSON.stringify([o.text.title, o.text.body, o.data.iauti.target ?? '', o.data.iauti.storeUrl ?? '']);
        groups.set(k, [...(groups.get(k) ?? []), o]);
      }
      const out: DeliveryResult[] = [];
      for (const g of groups.values()) out.push(...(await group(g)));
      return out;
    },
  };
}
