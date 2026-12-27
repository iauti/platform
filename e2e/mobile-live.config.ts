import { mobile } from '@e2e-dev/mobile';
import { defineConfig } from 'e2e';
import { HARNESS_APP, HARNESS_BUNDLE_ID } from './mobile/harness.ts';
import { secretsOf } from './support/model.ts';
import { platform } from './support/platform.ts';

/**
 * The harness's Live screen against the hosted cloud: a throwaway `e2e-` project (made and deleted
 * by the `platform` service), a manifest published to it, feedback from the phone, a team reply
 * back. Needs SUPABASE_SERVICE_ROLE_KEY (keychain) and a signed build on a real iPhone, a
 * simulator build, or the APK on an emulator (E2E_HARNESS_PLATFORM=android): `pnpm --filter @iauti/platform-e2e test:mobile-live`.
 */
const os = process.env.E2E_HARNESS_PLATFORM === 'android' ? 'android' : 'ios';
const phone = mobile({ platform: os, device: process.env.E2E_HARNESS_DEVICE || undefined });

export default defineConfig({
  projectId: 'iauti-platform-harness-live',
  tests: 'mobile-live/**/*.e2e.ts',
  output: '.e2e/mobile-live',
  // Not `platform`: the mobile engine has a fixture of that name (the OS).
  services: { cloud: platform },
  targets: [{ name: `harness-${os}`, engine: phone, app: { bundleId: HARNESS_BUNDLE_ID, appPath: HARNESS_APP } }],
  workers: 1,
  retries: 0,
  timeout: 180_000,
  actionTimeout: 20_000,
  assertionTimeout: 15_000,
  reporters: ['list', 'junit', 'markdown'],
  trace: 'retain-on-failure',
  video: 'off',
  secrets: secretsOf({ 'supabase-service-role': process.env.SUPABASE_SERVICE_ROLE_KEY }),
});
