// Generated from packages/push/src/types.ts by scripts/vendor-server-modules.mjs. Do not edit: change the package and re-run it.
/** The shapes the push module passes around. Push tokens and message text are never logged. */

export type TokenType = 'apns' | 'fcm' | 'expo';
export type Provider = 'webhook' | 'onesignal' | TokenType;
export type Via = 'webhook' | 'onesignal' | 'cloud';
export const PROVIDERS: readonly Provider[] = ['webhook', 'onesignal', 'apns', 'fcm', 'expo'];
export const CLOUD_PROVIDERS: readonly TokenType[] = ['apns', 'fcm', 'expo'];
export const isProvider = (v: unknown): v is Provider => typeof v === 'string' && (PROVIDERS as readonly string[]).includes(v);
export const isVia = (v: unknown): v is Via => v === 'webhook' || v === 'onesignal' || v === 'cloud';

/** Title and body for one locale. */
export interface PushText {
  title: string;
  body: string;
}
/** `{ <locale>: { title, body } }` */
export type PushMessage = Record<string, PushText>;

/** Who a send reaches (spec §13.2). `required` includes `block`. */
export interface Audience {
  platform: string;
  outcomes?: ('recommended' | 'required')[];
  below?: string;
}

/** One install a send claimed: what a provider needs to reach it. */
export interface Recipient {
  installId: string;
  /** Lowercase hex SHA-256 of the install id: what leaves the platform instead of the id. */
  installHash: string;
  userId: string | null;
  pushToken: string;
  tokenType: TokenType;
  platform: string;
  version: string;
  target: string | null;
  storeUrl: string | null;
  locale: string | null;
  installSource: string | null;
  provider: Provider;
}

export type DeliveryStatus = 'sent' | 'failed' | 'invalid';

/** What happened to one recipient. `error` is a short code (an HTTP status, a provider reason). */
export interface DeliveryResult {
  installId: string;
  status: DeliveryStatus;
  error?: string;
}

/** The text and data one recipient gets. */
export interface Outgoing {
  recipient: Recipient;
  text: PushText;
  /** `{ iauti: { type: 'update', target?, storeUrl? } }` (spec §13.3) */
  data: UpdatePayload;
}

export interface UpdatePayload {
  iauti: { type: 'update'; target?: string; storeUrl?: string };
}

/** A provider that delivers a batch. Never throws for one recipient; a thrown error fails the batch. */
export interface Sender {
  provider: Provider;
  send(batch: Outgoing[], context: SendContext): Promise<DeliveryResult[]>;
}

export interface SendContext {
  sendId: string;
  projectSlug: string;
  /** The send's message, all locales (webhook bodies carry it). */
  message: PushMessage;
}

export type Fetch = (input: string, init?: RequestInit) => Promise<Response>;
