// Generated from packages/push/src/senders.ts by scripts/vendor-server-modules.mjs. Do not edit: change the package and re-run it.
/** Builds a project's senders from its stored, sealed credentials. */
import type { ApnsSecret, ExpoSecret, FcmSecret, OneSignalSecret, WebhookSecret } from './credentials.ts';
import { decryptSecret } from './crypto.ts';
import { apnsSender } from './apns.ts';
import { expoSender } from './expo.ts';
import { fcmSender } from './fcm.ts';
import { oneSignalSender } from './onesignal.ts';
import { webhookSender } from './webhook.ts';
import type { StoredProvider } from './store.ts';
import type { Fetch, Provider, Sender } from './types.ts';

/** What a secret is bound to (AES-GCM additional data): the project and the provider. */
export const secretContext = (projectId: string, provider: Provider) => `push:${projectId}:${provider}`;

export async function buildSenders(projectId: string, stored: StoredProvider[], key: CryptoKey, opts: { fetch: Fetch; now?: () => number }): Promise<Map<Provider, Sender>> {
  const out = new Map<Provider, Sender>();
  for (const p of stored) {
    const secret = JSON.parse(await decryptSecret(key, p.secret, secretContext(projectId, p.provider)));
    const sender =
      p.provider === 'apns'
        ? apnsSender(secret as ApnsSecret, opts)
        : p.provider === 'fcm'
          ? fcmSender(secret as FcmSecret, opts)
          : p.provider === 'expo'
            ? expoSender(secret as ExpoSecret, opts)
            : p.provider === 'webhook'
              ? webhookSender(secret as WebhookSecret, opts)
              : oneSignalSender(secret as OneSignalSecret, opts);
    out.set(p.provider, sender);
  }
  return out;
}
