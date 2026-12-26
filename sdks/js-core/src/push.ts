/**
 * Update reminders by push (spec §13): reading the payload the server sends, so a tap on the
 * notification can open the store.
 */
import type { PushTokenType } from './plugin';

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
 * store link (your own store page). Returns whether the payload was an update reminder.
 */
export async function openUpdateFromNotification(
  payload: unknown,
  open: (url: string) => unknown,
  fallbackUrl?: string,
): Promise<boolean> {
  const update = updateFromNotification(payload);
  if (!update) return false;
  const url = update.storeUrl ?? fallbackUrl;
  if (url) await open(url);
  return true;
}

/** The token types the server accepts, for code that forwards `pushTokenType`. */
export const PUSH_TOKEN_TYPES: readonly PushTokenType[] = ['apns', 'fcm', 'expo'];
