// Generated from packages/push/src/webhook.ts by scripts/vendor-server-modules.mjs. Do not edit: change the package and re-run it.
/**
 * Bring your own provider, by webhook: the platform picks the audience, the customer's endpoint
 * sends. One POST per batch (at most 500), signed with the project's secret:
 *
 *   x-iauti-signature: sha256=<hex HMAC-SHA256 of the raw body>
 *   x-iauti-delivery:  <send id>:<first install hash>   (the same on a retry of the same batch)
 *
 * Any 2xx means the batch was handed over (`sent`); anything else fails the whole batch.
 */
import type { WebhookSecret } from './credentials.ts';
import { hmacSha256Hex } from './crypto.ts';
import type { DeliveryResult, Fetch, Outgoing, Sender } from './types.ts';
import { all, chunks, networkCode, timeout } from './pool.ts';

export interface WebhookBody {
  type: 'iauti.update_reminder';
  sendId: string;
  app: string;
  message: Record<string, { title: string; body: string }>;
  recipients: {
    installHash: string;
    userId: string | null;
    pushToken: string;
    tokenType: string;
    platform: string;
    version: string;
    target: string | null;
    storeUrl: string | null;
    locale: string | null;
    title: string;
    body: string;
  }[];
  data: Outgoing['data'];
  sentAt: string;
}

export function webhookSender(secret: WebhookSecret, { fetch, now = () => Date.now() }: { fetch: Fetch; now?: () => number }): Sender {
  return {
    provider: 'webhook',
    async send(batch, context) {
      const out: DeliveryResult[] = [];
      for (const c of chunks(batch, 500)) {
        const body: WebhookBody = {
          type: 'iauti.update_reminder',
          sendId: context.sendId,
          app: context.projectSlug,
          message: context.message,
          recipients: c.map((o) => ({
            installHash: o.recipient.installHash,
            userId: o.recipient.userId,
            pushToken: o.recipient.pushToken,
            tokenType: o.recipient.tokenType,
            platform: o.recipient.platform,
            version: o.recipient.version,
            target: o.recipient.target,
            storeUrl: o.recipient.storeUrl,
            locale: o.recipient.locale,
            title: o.text.title,
            body: o.text.body,
          })),
          // The payload apps read (spec §13.3), for the first recipient's target; each recipient
          // also carries its own target and storeUrl.
          data: c[0]!.data,
          sentAt: new Date(now()).toISOString(),
        };
        const raw = JSON.stringify(body);
        try {
          const res = await fetch(secret.url, {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              'user-agent': 'IAUTI-Platform-Push/1',
              'x-iauti-signature': `sha256=${await hmacSha256Hex(secret.signingSecret, raw)}`,
              'x-iauti-delivery': `${context.sendId}:${c[0]!.recipient.installHash.slice(0, 16)}`,
            },
            body: raw,
            redirect: 'manual',
            signal: timeout(20_000),
          });
          await res.body?.cancel().catch(() => undefined);
          out.push(...all(c, res.status >= 200 && res.status < 300 ? 'sent' : 'failed', res.status >= 200 && res.status < 300 ? undefined : String(res.status)));
        } catch (err) {
          out.push(...all(c, 'failed', networkCode(err)));
        }
      }
      return out;
    },
  };
}
