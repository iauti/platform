/** Opening harness scenarios and finding their elements, with exact locators (testIDs). */
import { test as base, type Device } from '@e2e-dev/mobile';
import { expect, type Screen } from 'e2e';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const HARNESS_BUNDLE_ID = 'com.iautilabs.platform.harness';
export const HARNESS_APP =
  process.env.E2E_HARNESS_APP ??
  join(dirname(fileURLToPath(import.meta.url)), '../../apps/harness/build', process.env.E2E_HARNESS_PLATFORM === 'android' ? 'PlatformHarness.apk' : 'PlatformHarness.app');

/** Installs the build once per worker (keeps the simulator's other apps alone). */
export const test = base.extend<{}, { harnessInstalled: void }>({
  harnessInstalled: [
    async ({ device }, use) => {
      await device.installApp();
      await use();
    },
    { scope: 'worker', auto: true },
  ],
});
export { describe, afterEach, beforeEach } from '@e2e-dev/mobile';
export { expect } from 'e2e';

/**
 * A fresh launch straight into a scenario. Launch arguments (NSUserDefaults) instead of a deep
 * link, which iOS would first confirm with "Open in …?".
 */
export async function openScenario(device: Device, id: string, caseIndex = 0, extra: string[] = []) {
  if (ANDROID) {
    // Android has no NSUserDefaults: a cold start through the deep link (no "Open in" prompt there).
    const query = [`case=${caseIndex}`];
    for (let i = 0; i + 1 < extra.length; i += 2) query.push(`${extra[i]!.replace(/^-harness/, '').toLowerCase()}=${encodeURIComponent(extra[i + 1]!)}`);
    await device.closeApp().catch(() => undefined);
    await device.openLink(`iauti-harness://scenario/${id}?${query.join('&')}`);
    await waitUntilRunning(device);
    return;
  }
  await device.openApp(HARNESS_BUNDLE_ID, {
    relaunch: true,
    launchArguments: ['-harnessScenario', id, '-harnessCase', String(caseIndex), ...extra],
  });
  // On a real iPhone openApp returns before the relaunched process is up; the first read would
  // fail with "app is not running". Wait for it (the simulator is up at once).
  if (PHYSICAL) await waitUntilRunning(device);
}

/** The run targets a real phone (E2E_HARNESS_PHYSICAL=1), not a simulator or emulator. */
export const PHYSICAL = process.env.E2E_HARNESS_PHYSICAL === '1';
/** The run targets Android (E2E_HARNESS_PLATFORM=android). */
export const ANDROID = process.env.E2E_HARNESS_PLATFORM === 'android';

async function waitUntilRunning(device: Device, timeoutMs = 20_000) {
  const until = Date.now() + timeoutMs;
  for (;;) {
    try {
      // Every scenario screen has exactly one verdict (in the header, or in the update gate).
      await expect(device.locator('id=verdict')).toBeVisible();
      return;
    } catch (error) {
      if (Date.now() > until || !/not running/i.test(String(error))) throw error;
      await new Promise((r) => setTimeout(r, 500));
    }
  }
}


/** The element with this testID, scrolled into view first (scenario pages run past one screen). */
export async function reveal(screen: Screen, testId: string, direction: 'down' | 'up' = 'down') {
  const target = screen.getByTestId(testId);
  try {
    await screen.scrollUntilVisible(target, { direction, timeout: 8_000 });
  } catch {
    // Already scrolled past it: look the other way.
    await screen.scrollUntilVisible(target, { direction: direction === 'down' ? 'up' : 'down', timeout: 8_000 });
  }
  return target;
}
