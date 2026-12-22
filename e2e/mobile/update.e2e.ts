import { describe, expect, openScenario, reveal, test } from './harness.ts';

describe('update outcomes', { tags: ['update'] }, () => {
  test('the list opens a scenario and back', async ({ app, screen }) => {
    await app.open();
    await expect(screen.getByTestId('harness-title')).toHaveText('Platform Harness');
    await expect(screen.getByTestId('harness-summary')).toContainText('scenarios');
    await screen.getByTestId('scenario-update-none').tap();
    await expect(screen.getByTestId('scenario-title')).toHaveText('No update');
    await expect(screen.getByTestId('act-outcome')).toHaveText('none');
    await expect(screen.getByTestId('update-no-prompt')).toHaveText('No update prompt.');
    await expect(screen.getByTestId('verdict')).toHaveText('PASS');
    await screen.getByTestId('harness-back').tap();
    await expect(screen.getByTestId('scenario-list')).toBeVisible();
  });

  test('no update: every spec case shows nothing', async ({ device, screen }) => {
    await openScenario(device, 'update-none');
    for (const [id, reason] of [
      ['up-to-date', 'up_to_date'],
      ['newer-than-latest', 'up_to_date'],
      ['skipped-version-gets-no-nudge', 'up_to_date'],
      ['exempt', 'exempt'],
      ['no-platform-entry', 'no_platform'],
      ['no-manifest', 'no_manifest'],
    ] as const) {
      await screen.getByTestId(`case-${id}`).tap();
      await expect(screen.getByTestId('act-reason')).toHaveText(reason);
      await expect(screen.getByTestId('verdict-update')).toHaveText('PASS');
      await expect(screen.getByTestId('update-banner')).toHaveCount(0);
      await expect(screen.getByTestId('update-gate')).toHaveCount(0);
    }
  });

  test('recommended: banner, store link, Later', async ({ device, screen }) => {
    await openScenario(device, 'update-recommended');
    await expect(screen.getByTestId('act-outcome')).toHaveText('recommended');
    await expect(screen.getByTestId('act-target')).toHaveText('1.5.0');
    await expect(screen.getByTestId('update-banner-title')).toHaveText('Update available');
    await screen.getByTestId('update-store').tap();
    await expect(screen.getByTestId('opened-url')).toHaveText('opened https://apps.apple.com/app/id1');
    await screen.getByTestId('update-later').tap();
    await expect(screen.getByTestId('update-banner')).toHaveCount(0);
    await expect(screen.getByTestId('update-state')).toContainText('dismissed true');
    await expect(screen.getByTestId('verdict')).toHaveText('PASS');
  });

  test('required: full-screen gate below the minimum', async ({ device, screen }) => {
    await openScenario(device, 'update-required');
    await expect(screen.getByTestId('update-gate')).toBeVisible();
    await expect(screen.getByTestId('update-gate-title')).toHaveText('Update available');
    await expect(screen.getByTestId('update-gate-outcome')).toHaveText('required · below_minimum → 1.5.0');
    await screen.getByTestId('update-gate-store').tap();
    await expect(screen.getByTestId('gate-opened-url')).toHaveText('opened https://apps.apple.com/app/id1');
    await expect(screen.getByTestId('verdict')).toHaveText('PASS');
  });

  test('kill switch: blocked, never softened by OS or store', async ({ device, screen }) => {
    for (const [i, outcome] of [
      [0, 'block · rule · kill-1.3.0 → 1.5.0'],
      [1, 'block · rule · kill-1.3.0 → 1.5.0'],
      [2, 'block · rule · kill-1.3.0 → 1.5.0'],
      [3, 'block · rule · bad'],
    ] as const) {
      await openScenario(device, 'update-kill-switch', i);
      await expect(screen.getByTestId('update-gate')).toBeVisible();
      await expect(screen.getByTestId('update-gate-outcome')).toContainText(outcome);
      await expect(screen.getByTestId('verdict')).toHaveText('PASS');
    }
    await expect(screen.getByTestId('update-gate-title')).toBeVisible();
  });

  test('store not ready, OS too old: no prompt', async ({ device, screen }) => {
    await openScenario(device, 'update-store-not-ready');
    await expect(screen.getByTestId('act-reason')).toHaveText('store_not_ready');
    await screen.getByTestId('case-store-serves-the-target').tap();
    await expect(screen.getByTestId('update-banner')).toBeVisible();
    await screen.getByTestId('case-store-lookup-failed').tap();
    await expect(screen.getByTestId('act-reason')).toHaveText('below_latest');
    await expect(screen.getByTestId('verdict')).toHaveText('PASS');
    await openScenario(device, 'update-os-unsupported');
    await expect(screen.getByTestId('act-reason')).toHaveText('os_unsupported');
    await expect(screen.getByTestId('update-banner')).toHaveCount(0);
    await screen.getByTestId('case-os-exactly-the-minimum').tap();
    await expect(screen.getByTestId('update-banner')).toBeVisible();
    await expect(screen.getByTestId('verdict')).toHaveText('PASS');
  });

  test('markdown message renders in the banner and the gate', async ({ device, screen }) => {
    await openScenario(device, 'update-markdown');
    await expect(await reveal(screen, 'act-format')).toHaveText('markdown');
    await expect(await reveal(screen, 'update-banner-title')).toHaveText('Version 2.0 is here');
    await screen.scrollUntilVisible(screen.getByText('Offline export'));
    await expect(screen.getByText('Faster sync')).toBeVisible();
    await expect(screen.getByText('release notes')).toBeVisible();
    await expect(await reveal(screen, 'update-store')).toHaveText('Update now');
    await openScenario(device, 'update-markdown', 1);
    await expect(screen.getByTestId('update-gate-title')).toHaveText('Version 2.0 is here');
    await expect(screen.getByText('A new dark theme')).toBeVisible();
    await expect(screen.getByTestId('verdict')).toHaveText('PASS');
  });
});
