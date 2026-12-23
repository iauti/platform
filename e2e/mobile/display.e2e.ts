import { PHYSICAL, afterEach, describe, expect, openScenario, reveal, test } from './harness.ts';

const TITLES = ['Update available', 'Update verfügbar', 'Update verfügbar', 'Доступно обновление', 'Actualizare disponibilă', 'Update available'];

describe('locale and appearance', { tags: ['display'] }, () => {
  test('message locale with fallback: en, de, de-AT, ru, ro, fr-FR', async ({ device, screen }) => {
    for (const [index, title] of TITLES.entries()) {
      await openScenario(device, 'locale-pick', index);
      await expect(await reveal(screen, 'act-title')).toHaveText(title);
      await expect(await reveal(screen, 'update-banner-title')).toHaveText(title);
      await expect(screen.getByTestId('verdict')).toHaveText('PASS');
    }
    await expect(await reveal(screen, 'verdict-locale')).toHaveText('PASS');
  });

  test('the harness locale setting reaches cases without their own', async ({ device, screen }) => {
    await openScenario(device, 'update-none', 0, ['-harnessLocale', 'ru']);
    await expect(screen.getByTestId('case-device')).toContainText('locale ru');
    await screen.getByTestId('harness-back').tap();
    await expect(await reveal(screen, 'locale-ru')).toBeSelected();
  });

  test('dark theme', async ({ device, screen }) => {
    await openScenario(device, 'appearance', 0, ['-harnessTheme', 'dark']);
    await expect(screen.getByTestId('theme-is-dark')).toHaveCount(1);
    await expect(await reveal(screen, 'update-banner-title')).toHaveText('Version 2.0 is here');
    await expect(screen.getByTestId('verdict')).toHaveText('PASS');
  });

  let restoreTextSize: (() => Promise<void>) | undefined;
  afterEach(async () => {
    await restoreTextSize?.();
    restoreTextSize = undefined;
  });

  // agent-device sets text size on simulators only.
  test.skipIf(PHYSICAL)('largest accessibility text size', async ({ device, screen }) => {
    const { client, selection } = device.unstable_raw;
    const settings = (client as unknown as { settings: { update(o: object): Promise<unknown> } }).settings;
    restoreTextSize = async () => {
      await settings.update({ ...selection, setting: 'text-size', state: 'large' });
    };
    await settings.update({ ...selection, setting: 'text-size', state: 'accessibility-extra-extra-extra-large' });
    await openScenario(device, 'appearance');
    await expect(screen.getByTestId('verdict')).toHaveText('PASS');
    await expect(await reveal(screen, 'update-banner-title')).toHaveText('Version 2.0 is here');
    await screen.getByTestId('harness-back').tap();
    await expect(await reveal(screen, 'appearance-state')).not.toContainText('font scale 1.00');
  });
});
