import { web } from '@e2e-dev/web';
import { gateway } from 'ai';
import { defineConfig } from 'e2e';
import { chatgpt } from 'e2e/oauth/chatgpt';
import { AGENT_SOURCE, DASHBOARD_URL } from './support/env.ts';
import { platform } from './support/platform.ts';

/**
 * The live IAUTI Platform: the dashboard on Vercel and the app API on Supabase.
 * Run with `pnpm --filter @iauti/platform-e2e test:e2e` (README.md). Agent steps use this
 * machine's Codex CLI login (ChatGPT subscription) when there is one, else Vercel AI Gateway
 * (AI_GATEWAY_API_KEY); E2E_AGENT and E2E_MODEL override.
 */
const model =
  AGENT_SOURCE === 'codex'
    ? chatgpt(process.env.E2E_MODEL ?? 'gpt-6-luna')
    : AGENT_SOURCE === 'gateway'
      ? gateway(process.env.E2E_MODEL ?? 'anthropic/claude-haiku-5-5')
      : undefined;
const codexAccess = (() => {
  try {
    return JSON.parse(process.env.E2E_OAUTH_CREDENTIALS ?? '{}').openai?.access as string | undefined;
  } catch {
    return undefined;
  }
})();

/** Keys the runner holds. Registered as secrets so every report, log and trace redacts them. */
const secretValues = {
  'supabase-service-role': process.env.SUPABASE_SERVICE_ROLE_KEY,
  'stripe-secret': process.env.STRIPE_SECRET_KEY,
  'ai-gateway': process.env.AI_GATEWAY_API_KEY,
  'codex-access': codexAccess,
};
const secrets = Object.fromEntries(Object.entries(secretValues).filter((e): e is [string, string] => typeof e[1] === 'string' && e[1].length >= 6));

export default defineConfig({
  projectId: 'iauti-platform-e2e',
  tests: 'tests/**/*.e2e.ts',
  services: { platform },
  targets: [
    {
      name: 'chromium',
      engine: web({ viewport: { width: 1440, height: 900 }, locale: 'en-US', timezoneId: 'Europe/Vienna' }),
      app: { url: DASHBOARD_URL },
    },
  ],
  // One signed-in user, one Free app: the flow runs in order, on one worker.
  workers: 1,
  // One retry for network blips (Chromium sometimes times out on the CDN here); e2e marks such a pass as flaky.
  retries: 1,
  timeout: 120_000,
  actionTimeout: 20_000,
  assertionTimeout: 15_000,
  reporters: ['list', 'junit', 'markdown'],
  trace: 'retain-on-failure',
  video: 'retain-on-failure',
  ...(model
    ? {
        agents: {
          default: {
            model,
            maxSteps: 15,
            maxModelCalls: 15,
            context: 'IAUTI Platform dashboard: projects (apps) with a manifest editor ("Update rules"), a feedback inbox, billing (Stripe) and settings.',
          },
        },
      }
    : {}),
  secrets,
});
