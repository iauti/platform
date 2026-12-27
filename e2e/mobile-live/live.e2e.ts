/**
 * The round trip an app integration depends on, against the hosted cloud: the dashboard side
 * (here the `platform` service) publishes, the phone picks it up; the phone sends feedback with a
 * screenshot, the team replies, the phone shows the reply. The project is a throwaway `e2e-` one.
 */
import type { Device } from '@e2e-dev/mobile';
import type config from '../mobile-live.config.ts';
import { ANDROID, HARNESS_BUNDLE_ID, PHYSICAL, describe, expect, reveal, test as harnessTest } from '../mobile/harness.ts';

const test = harnessTest.extend<{}, {}, typeof config>({});

/** The harness reports version 1.0.0 (app.json) on both OSes: a minimum above it makes the update required. */
const PLAY = 'https://play.google.com/store/apps/details?id=com.iautilabs.platform.harness';
const gated = (runId: string) => ({
  schemaVersion: 1,
  platforms: {
    ios: { minimum: '1.0.1', latest: '1.0.1', storeUrl: 'https://apps.apple.com/app/id6836793095' },
    android: { minimum: '1.0.1', latest: '1.0.1', storeUrl: PLAY },
  },
  feedback: { enabled: true, screenshot: true, email: 'optional', shake: false },
  notices: [{ id: 'maintenance', style: 'banner', text: { en: { title: `Maintenance ${runId}`, body: 'Syncing pauses on Saturday.' } } }],
  rules: [],
});
const relaxed = {
  schemaVersion: 1,
  platforms: { ios: { latest: '1.0.0', storeUrl: 'https://apps.apple.com/app/id6836793095' }, android: { latest: '1.0.0', storeUrl: PLAY } },
  feedback: { enabled: true, screenshot: true, email: 'optional', shake: false },
  notices: [],
  rules: [],
};

async function openLive(device: Device, key: string) {
  if (ANDROID) {
    // No launch arguments on Android: a cold start through the live link, key in the query.
    await device.closeApp().catch(() => undefined);
    await device.openLink(`iauti-harness://live?key=${encodeURIComponent(key)}`);
  } else {
    await device.openApp(HARNESS_BUNDLE_ID, { relaunch: true, launchArguments: ['-harnessLive', '1', '-harnessLiveKey', key] });
  }
  const until = Date.now() + 20_000;
  for (;;) {
    try {
      await expect(device.locator('id=live-title')).toBeVisible();
      return;
    } catch (error) {
      if (!(PHYSICAL || ANDROID) || Date.now() > until || !/not running/i.test(String(error))) throw error;
      await new Promise((r) => setTimeout(r, 500));
    }
  }
}

async function poll<T>(read: () => Promise<T | null>, timeoutMs = 20_000): Promise<T> {
  const until = Date.now() + timeoutMs;
  for (;;) {
    const value = await read();
    if (value) return value;
    if (Date.now() > until) throw new Error('timed out waiting for the server');
    await new Promise((r) => setTimeout(r, 1_000));
  }
}

describe('live cloud', { tags: ['live'] }, () => {
  test('a publish reaches the phone; feedback reaches the team and the reply comes back', async ({ device, screen, services }) => {
    const platform = services.cloud;
    const project = await platform.createProject('live', gated(platform.runId));
    await openLive(device, project.publicKey);

    // What the dashboard published: a required update and a banner.
    await expect(screen.getByTestId('live-start')).toContainText('manifest');
    await expect(await reveal(screen, 'live-update-outcome')).toHaveText('outcome required');
    await expect(await reveal(screen, 'live-notice-maintenance-title')).toHaveText(`Maintenance ${platform.runId}`);

    // A new publish, picked up by a refresh: no update, no notice.
    await platform.publishManifest(project.slug, relaxed);
    await (await reveal(screen, 'live-refresh', 'up')).tap();
    await expect(await reveal(screen, 'live-update-outcome')).toHaveText('outcome none');
    await expect(await reveal(screen, 'live-notices-count')).toHaveText('0 notices');

    // Feedback reaches the project. On Free the screenshot is dropped (a Pro feature)…
    const send = async (message: string) => {
      await (await reveal(screen, 'live-feedback-message')).fill(message);
      await device.dismissKeyboard();
      await (await reveal(screen, 'live-feedback-send')).tap();
      await expect(await reveal(screen, 'live-feedback-result')).toHaveText('sent with screenshot');
      return poll(() => platform.reportByMessage(project.slug, message));
    };
    const free = await send(`Live e2e ${platform.runId}: on Free`);
    expect(free.attachments).toBe(0);
    expect(free.storedObjects).toBe(0);
    // …on Pro it is stored with the report.
    await platform.setPlan('pro');
    const report = await send(`Live e2e ${platform.runId}: export does nothing`);
    expect(report.attachments).toBe(1);
    expect(report.storedObjects).toBe(1);

    // The team's reply shows up in the app.
    const reply = `Thanks! Fixed in 1.0.1 (${platform.runId})`;
    await platform.replyAsTeam(project.slug, report.id, reply);
    await (await reveal(screen, 'live-refresh', 'up')).tap();
    await expect(await reveal(screen, 'live-threads-count')).toHaveText('2 threads');
    await expect(screen.getByText(reply)).toBeVisible();
  });
});
