/** Where the suite points, and the fixed identity of its test user. Plain values only (no secrets). */

export const DASHBOARD_URL = (process.env.E2E_DASHBOARD_URL ?? 'https://platform.iautilabs.com').replace(/\/$/, '');
export const SUPABASE_URL = (process.env.E2E_SUPABASE_URL ?? 'https://vrikczqbetcgztgczzlt.supabase.co').replace(/\/$/, '');
export const API_URL = `${SUPABASE_URL}/functions/v1/platform-api`;

/** The dedicated user. Never a platform admin, starts on Free; the teardown leaves only this user. */
export const E2E_EMAIL = 'e2e@iautilabs.com';
/** Every project the suite creates starts with this; teardown deletes only these. */
export const SLUG_PREFIX = 'e2e-';

/**
 * Where agent steps get a model, set by scripts/run.mjs: `codex` (this machine's Codex CLI login,
 * a ChatGPT subscription), `gateway` (AI_GATEWAY_API_KEY) or `none`. Tests that need one use
 * `test.skipIf(!HAS_MODEL)`.
 */
export const AGENT_SOURCE = process.env.E2E_AGENT_SOURCE ?? (process.env.AI_GATEWAY_API_KEY ? 'gateway' : 'none');
export const HAS_MODEL = AGENT_SOURCE !== 'none';
/** The Stripe Checkout + portal round trip needs the Stripe test key for its cleanup. */
export const HAS_STRIPE = Boolean(process.env.STRIPE_SECRET_KEY);
