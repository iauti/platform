import { describe, expect, openScenario, reveal, test } from './harness.ts';

describe('notices', { tags: ['notices'] }, () => {
  test('targeting: window, rollout, region, dismissed, expired', async ({ device, screen }) => {
    await openScenario(device, 'notices-spec');
    for (const [id, want] of [
      ['window-rollout-region', 'maintenance, de-only, always'],
      ['dismissed-and-expired', 'half'],
      ['no-manifest', '(none)'],
    ] as const) {
      await screen.getByTestId(`case-${id}`).tap();
      await expect(await reveal(screen, 'act-notices')).toHaveText(want);
      await expect(await reveal(screen, 'verdict-notices')).toHaveText('PASS');
    }
    await expect(await reveal(screen, 'notices-empty')).toBeVisible();
  });

  test('banner, markdown sheet, non-dismissible; a dismissal survives a restart', async ({ device, screen }) => {
    await openScenario(device, 'notices-styles');
    await expect(await reveal(screen, 'act-notices')).toHaveText('sync-paused, whats-new, terms');
    await expect(await reveal(screen, 'notice-sync-paused-title')).toHaveText('Sync is paused tonight');
    await expect(await reveal(screen, 'notice-whats-new-title')).toHaveText("What's new");
    await expect(await reveal(screen, 'notice-terms-action')).toHaveText('Read');
    await expect(screen.getByTestId('notice-terms-dismiss')).toHaveCount(0);
    await (await reveal(screen, 'notice-sync-paused-dismiss')).tap();
    await expect(screen.getByTestId('notice-sync-paused')).toHaveCount(0);
    await screen.getByTestId('harness-restart').tap();
    await expect(await reveal(screen, 'act-notices')).toHaveText('whats-new, terms');
    await expect(screen.getByTestId('notice-sync-paused')).toHaveCount(0);
    await expect(screen.getByTestId('verdict')).toHaveText('PASS');
  });

  test('a fact-targeted notice appears for plan=pro', async ({ device, screen }) => {
    await openScenario(device, 'notices-styles', 1);
    await expect(await reveal(screen, 'notice-pro-only-title')).toHaveText('Thanks for going Pro');
    await expect(screen.getByTestId('verdict')).toHaveText('PASS');
  });

  test('markdown reading: every spec case parses', async ({ device, screen }) => {
    await openScenario(device, 'markdown-spec');
    await expect(screen.getByTestId('markdown-count')).toHaveText('32/32 cases parse as expected');
    await expect(screen.getByTestId('verdict-markdown')).toHaveText('PASS');
  });
});
