// Generated from packages/push/src/credentials.ts by scripts/vendor-server-modules.mjs. Do not edit: change the package and re-run it.
/**
 * Provider credentials as the dashboard sends them, checked, and split into the secret (stored
 * encrypted, never read back) and the summary (what the dashboard shows: "configured, key id …").
 */
import { importP8, importRsaPem, randomHex } from './crypto.ts';
import type { Provider } from './types.ts';

export interface WebhookSecret {
  url: string;
  signingSecret: string;
}
export interface OneSignalSecret {
  appId: string;
  restApiKey: string;
}
export interface ApnsSecret {
  keyId: string;
  teamId: string;
  bundleId: string;
  p8: string;
}
export interface FcmSecret {
  projectId: string;
  clientEmail: string;
  privateKey: string;
  tokenUri: string;
}
export interface ExpoSecret {
  accessToken: string | null;
}
export type ProviderSecret = WebhookSecret | OneSignalSecret | ApnsSecret | FcmSecret | ExpoSecret;

export interface ParsedCredentials {
  provider: Provider;
  secret: ProviderSecret;
  summary: Record<string, string | boolean>;
  /** Shown to the owner once (the webhook signing secret), never again. */
  revealOnce?: { signingSecret: string };
}

/** A refusal with a short code the dashboard turns into a sentence. */
export class CredentialsError extends Error {
  constructor(readonly code: string) {
    super(`credentials: ${code}`);
    this.name = 'CredentialsError';
  }
}

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Checks `config` for `provider`. Keys are imported once here, so a broken `.p8` or service
 * account is refused when it is saved, not on the first send.
 */
export async function parseCredentials(provider: Provider, config: unknown): Promise<ParsedCredentials> {
  const c = (config && typeof config === 'object' ? config : {}) as Record<string, unknown>;
  switch (provider) {
    case 'webhook': {
      const url = str(c.url);
      let parsed: URL;
      try {
        parsed = new URL(url);
      } catch {
        throw new CredentialsError('webhook.url');
      }
      if (parsed.protocol !== 'https:' || parsed.username || parsed.password) throw new CredentialsError('webhook.url');
      const signingSecret = `whsec_${randomHex(24)}`;
      return { provider, secret: { url: parsed.toString(), signingSecret }, summary: { host: parsed.host }, revealOnce: { signingSecret } };
    }
    case 'onesignal': {
      const appId = str(c.appId);
      const restApiKey = str(c.restApiKey);
      if (!UUID.test(appId)) throw new CredentialsError('onesignal.appId');
      if (restApiKey.length < 20 || restApiKey.length > 400) throw new CredentialsError('onesignal.restApiKey');
      return { provider, secret: { appId, restApiKey }, summary: { appId } };
    }
    case 'apns': {
      const keyId = str(c.keyId).toUpperCase();
      const teamId = str(c.teamId).toUpperCase();
      const bundleId = str(c.bundleId);
      const p8 = str(c.p8);
      if (!/^[A-Z0-9]{10}$/.test(keyId)) throw new CredentialsError('apns.keyId');
      if (!/^[A-Z0-9]{10}$/.test(teamId)) throw new CredentialsError('apns.teamId');
      if (!/^[A-Za-z0-9.-]{1,155}$/.test(bundleId)) throw new CredentialsError('apns.bundleId');
      await importP8(p8).catch(() => {
        throw new CredentialsError('apns.p8');
      });
      return { provider, secret: { keyId, teamId, bundleId, p8 }, summary: { keyId, teamId, bundleId } };
    }
    case 'fcm': {
      let account: Record<string, unknown>;
      try {
        account = typeof c.serviceAccount === 'string' ? JSON.parse(c.serviceAccount) : (c.serviceAccount as Record<string, unknown>);
      } catch {
        throw new CredentialsError('fcm.serviceAccount');
      }
      const projectId = str(account?.project_id);
      const clientEmail = str(account?.client_email);
      const privateKey = str(account?.private_key);
      const tokenUri = str(account?.token_uri) || 'https://oauth2.googleapis.com/token';
      if (account?.type !== 'service_account' || !/^[a-z][a-z0-9-]{4,61}$/.test(projectId) || !clientEmail.includes('@')) {
        throw new CredentialsError('fcm.serviceAccount');
      }
      if (!/^https:\/\/oauth2\.googleapis\.com\//.test(tokenUri)) throw new CredentialsError('fcm.serviceAccount');
      await importRsaPem(privateKey).catch(() => {
        throw new CredentialsError('fcm.privateKey');
      });
      return { provider, secret: { projectId, clientEmail, privateKey, tokenUri }, summary: { projectId, clientEmail } };
    }
    case 'expo': {
      const accessToken = str(c.accessToken) || null;
      if (accessToken && accessToken.length > 400) throw new CredentialsError('expo.accessToken');
      return { provider, secret: { accessToken }, summary: { accessToken: accessToken !== null } };
    }
  }
}
