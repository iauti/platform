// Generated from packages/push/src/message.ts by scripts/vendor-server-modules.mjs. Do not edit: change the package and re-run it.
/**
 * Reminder text and payload (spec §13.3): per-locale title and body, picked for the install's
 * locale by spec §10's rule, defaulting to the platform's update message; the data every push
 * carries.
 */
import type { PushMessage, PushText, UpdatePayload } from './types.ts';

export const TITLE_MAX = 80;
export const BODY_MAX = 240;
export const LOCALES_MAX = 30;
const LOCALE = /^[A-Za-z]{2,3}(-[A-Za-z0-9]{1,8}){0,3}$/;

/** Used when neither the sender nor the manifest has text. */
export const DEFAULT_TEXT: PushText = { title: 'Update available', body: 'A new version is ready. Tap to update.' };

/** Markdown (spec §10.1) read as plain text, enough for a notification. */
export function plainText(s: string): string {
  return s
    .replace(/\[([^\]]*)\]\((?:[^()]|\([^)]*\))*\)/g, '$1')
    .replace(/<((?:https?|mailto):[^>]+)>/g, '$1')
    .replace(/(?<![\\\w*_])(\*\*\*|\*\*|__|\*|_)(?=\S)([^]*?[^\s\\])\1(?![\w*_])/g, '$2')
    .replace(/\\([!-/:-@[-`{-~])/g, '$1')
    .replace(/^[ \t]*(?:[-*+]|\d+[.)])[ \t]+/gm, '• ')
    .replace(/[ \t]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

const clip = (s: string, max: number) => (s.length <= max ? s : s.slice(0, max - 1).trimEnd() + '…');

/**
 * The manifest's update message (`{ <locale>: { title?, body?, action? } }`) as push text: each
 * locale with a title or body, markdown read as plain, missing parts from DEFAULT_TEXT, clipped to
 * the limits. No usable entry: DEFAULT_TEXT in English.
 */
export function messageFromManifest(message: unknown): PushMessage {
  const out: PushMessage = {};
  if (message && typeof message === 'object' && !Array.isArray(message)) {
    for (const [locale, v] of Object.entries(message as Record<string, unknown>)) {
      if (!LOCALE.test(locale) || !v || typeof v !== 'object') continue;
      const t = v as { title?: unknown; body?: unknown };
      const title = typeof t.title === 'string' ? plainText(t.title) : '';
      const body = typeof t.body === 'string' ? plainText(t.body) : '';
      if (!title && !body) continue;
      out[locale] = { title: clip(title || DEFAULT_TEXT.title, TITLE_MAX), body: clip(body || DEFAULT_TEXT.body, BODY_MAX) };
      if (Object.keys(out).length >= LOCALES_MAX) break;
    }
  }
  return Object.keys(out).length ? out : { en: { ...DEFAULT_TEXT } };
}

/** Why a message is refused (the same checks as ops.push_message_check), or null when it is fine. */
export function messageProblem(message: unknown): string | null {
  if (!message || typeof message !== 'object' || Array.isArray(message)) return 'message';
  const entries = Object.entries(message as Record<string, unknown>);
  if (entries.length < 1 || entries.length > LOCALES_MAX) return 'message.locales';
  for (const [locale, v] of entries) {
    if (!LOCALE.test(locale)) return 'message.locale';
    const t = v as { title?: unknown; body?: unknown } | null;
    if (!t || typeof t.title !== 'string' || typeof t.body !== 'string') return 'message.text';
    const title = t.title.trim().length;
    const body = t.body.trim().length;
    if (title < 1 || title > TITLE_MAX || body < 1 || body > BODY_MAX) return 'message.text';
  }
  return null;
}

/** Spec §10: exact locale, then its language, then `en`, then the first entry. */
export function pickText(message: PushMessage, locale: string | null | undefined): PushText {
  const keys = Object.keys(message);
  const exact = locale ? keys.find((k) => k.toLowerCase() === locale.toLowerCase()) : undefined;
  const language = locale ? keys.find((k) => k.toLowerCase() === locale.split('-')[0]!.toLowerCase()) : undefined;
  const key = exact ?? language ?? (message.en ? 'en' : keys[0]);
  return (key && message[key]) || DEFAULT_TEXT;
}

/** The data every reminder carries (spec §13.3). */
export function updatePayload(target: string | null | undefined, storeUrl: string | null | undefined): UpdatePayload {
  return { iauti: { type: 'update', ...(target ? { target } : {}), ...(storeUrl ? { storeUrl } : {}) } };
}
