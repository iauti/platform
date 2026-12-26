// Generated from packages/push/src/token.ts by scripts/vendor-server-modules.mjs. Do not edit: change the package and re-run it.
/** Spec §13.1, the same rule as ops.push_token_type in the database. */
import type { TokenType } from './types.ts';

export const isTokenType = (v: unknown): v is TokenType => v === 'apns' || v === 'fcm' || v === 'expo';

export function inferTokenType(token: string | null | undefined, platform: string | null | undefined, explicit?: unknown): TokenType | null {
  if (!token) return null;
  if (isTokenType(explicit)) return explicit;
  if (token.startsWith('ExponentPushToken[')) return 'expo';
  if (platform === 'ios' && /^[0-9a-fA-F]{64}$/.test(token)) return 'apns';
  if (platform === 'android') return 'fcm';
  return null;
}
