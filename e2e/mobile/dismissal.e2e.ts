import { describe, expect, openScenario, reveal, test } from './harness.ts';

describe('dismissal memory and fresh text', { tags: ['dismissal'] }, () => {
  test('Later holds per prompt key; new text asks again; required ignores it', async ({ device, screen }) => {
    await openScenario(device, 'dismiss-per-key');
    await expect(await reveal(screen, 'update-banner-title')).toHaveText('Version 2.0 is ready');
    await (await reveal(screen, 'update-later')).tap();
    await expect(await reveal(screen, 'update-no-prompt')).toHaveText('Prompt dismissed ("Later").');
    await screen.getByTestId('harness-restart').tap();
    await expect(await reveal(screen, 'update-no-prompt')).toHaveText('Prompt dismissed ("Later").');
    await (await reveal(screen, 'case-v2', 'up')).tap();
    await expect(await reveal(screen, 'update-banner-title')).toHaveText('Version 2.0: offline export');
    await (await reveal(screen, 'case-required', 'up')).tap();
    await expect(screen.getByTestId('update-gate-title')).toHaveText('Version 2.0 is ready');
    await expect(screen.getByTestId('verdict')).toHaveText('PASS');
  });

  test('the banner waits for fresh text; a required gate shows at once', async ({ device, screen }) => {
    await openScenario(device, 'freshest-text', 0);
    await expect(await reveal(screen, 'update-banner-title')).toHaveText('Update to 2.0 with offline export');
    await expect(screen.getByText('Update to 2.0 (old text)')).toHaveCount(0);
    await openScenario(device, 'freshest-text', 1);
    await expect(screen.getByTestId('update-gate-title')).toHaveText('Version 1.4 has stopped working', { timeout: 3_000 });
    await expect(screen.getByTestId('verdict')).toHaveText('PASS');
  });
});
