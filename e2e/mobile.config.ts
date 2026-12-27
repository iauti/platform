import { mobile } from '@e2e-dev/mobile';
import { mobileTools } from '@e2e-dev/mobile/tools';
import { defineConfig } from 'e2e';
import { HARNESS_APP, HARNESS_BUNDLE_ID } from './mobile/harness.ts';
import { agentModel, codexAccess, secretsOf } from './support/model.ts';

/**
 * The harness app (apps/harness) on an iOS simulator: every UI surface of
 * @iauti/platform-react-native from fixed manifests, offline. Build it first
 * (`pnpm --filter @iauti/platform-harness build:ios`), then
 * `pnpm --filter @iauti/platform-e2e test:mobile`. E2E_HARNESS_DEVICE names the simulator (name
 * or UDID); without it the run takes a booted simulator no other agent-device session holds.
 */
const platform = process.env.E2E_HARNESS_PLATFORM === 'android' ? 'android' : 'ios';
const iphone = mobile({ platform, device: process.env.E2E_HARNESS_DEVICE || undefined });

export default defineConfig({
  projectId: 'iauti-platform-harness',
  tests: 'mobile/**/*.e2e.ts',
  output: '.e2e/mobile',
  targets: [{ name: `harness-${platform}`, engine: iphone, app: { bundleId: HARNESS_BUNDLE_ID, appPath: HARNESS_APP } }],
  workers: 1,
  retries: 0,
  timeout: 120_000,
  actionTimeout: 20_000,
  assertionTimeout: 10_000,
  reporters: ['list', 'junit', 'markdown'],
  trace: 'retain-on-failure',
  video: 'off',
  ...(agentModel
    ? {
        agents: {
          default: {
            model: agentModel,
            tools: mobileTools(iphone),
            maxSteps: 15,
            maxModelCalls: 15,
            context:
              'Platform Harness: a mobile test app. The first screen lists scenarios (update outcomes, notices, review, feedback…); a scenario screen shows expected vs actual values, a PASS/FAIL verdict and the SDK UI (update banner, full-screen update gate, notices, feedback form).',
          },
        },
      }
    : {}),
  secrets: secretsOf({ 'ai-gateway': process.env.AI_GATEWAY_API_KEY, 'codex-access': codexAccess }),
});
