/**
 * Update reminders by push (spec §13): reading the payload the server sends, so a tap on the
 * notification can open the store.
 */
import type { Identity, PushTokenType } from './plugin';

/** What an update reminder carries. Either field may be missing. */
export interface UpdateNotification {
  target?: string;
  storeUrl?: string;
}

const STORE_URL = /^(https:|itms-apps:|market:)/i;
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function payloadOf(v: unknown): Record<string, unknown> | null {
  if (typeof v === 'string') {
    try {
      return payloadOf(JSON.parse(v));
    } catch {
      return null;
    }
  }
  return isObject(v) ? v : null;
}

/**
 * The update reminder in a notification's payload (APNs `userInfo`, FCM `data`, Expo
 * `content.data`, React Native Firebase's `remoteMessage`), or null when it is not one.
 * Looks for `iauti` at the top, then under `data`; a JSON string is parsed.
 */
export function updateFromNotification(payload: unknown): UpdateNotification | null {
  if (!isObject(payload)) return null;
  const raw = payload.iauti ?? (isObject(payload.data) ? payload.data.iauti : undefined);
  const p = payloadOf(raw);
  if (!p || p.type !== 'update') return null;
  const out: UpdateNotification = {};
  if (typeof p.target === 'string' && p.target) out.target = p.target;
  if (typeof p.storeUrl === 'string' && STORE_URL.test(p.storeUrl)) out.storeUrl = p.storeUrl;
  return out;
}

/**
 * Opens the store for an update reminder the user tapped. `open` is the platform's URL opener
 * (React Native's `Linking.openURL`, `window.open`). `fallbackUrl` is used when the payload has no
 * store link: your own store page, or several links tried in order until one opens (see
 * `storeLinksFor`). Returns whether the payload was an update reminder.
 */
export async function openUpdateFromNotification(
  payload: unknown,
  open: (url: string) => unknown,
  fallback?: string | readonly string[],
): Promise<boolean> {
  const update = updateFromNotification(payload);
  if (!update) return false;
  const links = update.storeUrl ? [update.storeUrl] : typeof fallback === 'string' ? [fallback] : [...(fallback ?? [])];
  for (const [i, link] of links.entries()) {
    try {
      await open(link);
      break;
    } catch (err) {
      // No Play app / no handler for the scheme: try the next link.
      if (i === links.length - 1) throw err;
    }
  }
  return true;
}

/** The token types the server accepts, for code that forwards `pushTokenType`. */
export const PUSH_TOKEN_TYPES: readonly PushTokenType[] = ['apns', 'fcm', 'expo'];

/** Where the device's push token comes from: your push library (OneSignal, Firebase, Expo). */
export interface PushTokenSource {
  /** The service that issued the token: `apns` for a raw iOS token, `fcm` on Android, `expo`. */
  type: PushTokenType;
  /** The token the library holds now, or null when it has none (no permission yet). */
  current(): Promise<string | null> | string | null;
  /** Calls `listener` whenever the token changes or goes away. Returns the unsubscribe, if any. */
  subscribe?(listener: (token: string | null) => void): (() => void) | void;
}

/** Builds the push part of `identify`: never a user id, only the device's token. */
export class PushIdentityFactory {
  /** A token the push library registered, with the service that issued it. */
  static registered(token: string, type: PushTokenType): Identity {
    return { pushToken: token, pushTokenType: type };
  }

  /** The token went away (permission revoked, reinstall): clears it on the server. */
  static cleared(): Identity {
    return { pushToken: '' };
  }

  /** The identity for a token, or the clearing one when there is none. */
  static of(token: string | null, type: PushTokenType): Identity {
    return token ? PushIdentityFactory.registered(token, type) : PushIdentityFactory.cleared();
  }
}

/** The one call `syncPushToken` needs from the client. */
export interface PushIdentifier {
  identify(identity: Identity): Promise<unknown>;
}

/**
 * Keeps the server's push token in step with your push library, so the dashboard can remind
 * installs that are behind: sends the current token (if any), then every change, and clears it
 * when it goes away. Never asks for permission. Failures are swallowed (the next change retries).
 * Returns the unsubscribe.
 */
export function syncPushToken(ops: PushIdentifier, source: PushTokenSource): () => void {
  const send = (token: string | null) => void ops.identify(PushIdentityFactory.of(token, source.type)).catch(() => undefined);
  void Promise.resolve()
    .then(() => source.current())
    .then((token) => {
      if (token) send(token);
    })
    .catch(() => undefined);
  let off: (() => void) | void;
  try {
    off = source.subscribe?.(send);
  } catch {
    off = undefined;
  }
  return () => {
    try {
      off?.();
    } catch {
      /* the library's unsubscribe failed; nothing more to stop */
    }
  };
}
