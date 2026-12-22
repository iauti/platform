import { describe, expect, openScenario, reveal, test } from './harness.ts';

/** [case index, moment, results after one tap each]. */
const CASES: Array<[number, string, string[]]> = [
  [2, 'export_done', ['disabled']],
  [3, 'nope', ['unknown_moment']],
  [4, 'pro_only', ['condition']],
  [5, 'export_done', ['min_sessions']],
  [6, 'export_done', ['min_days']],
  [7, 'export_done', ['once_per_version']],
  [8, 'every_version_off', ['cooldown']],
  [9, 'export_done', ['yearly_cap']],
];

describe('review moments', { tags: ['review'] }, () => {
  test('ok once, then once per version; the store prompt shows once', async ({ device, screen }) => {
    await openScenario(device, 'review-moments');
    await expect(await reveal(screen, 'review-shown')).toHaveText('store prompts shown: 0');
    await (await reveal(screen, 'review-moment-export_done')).tap();
    await expect(await reveal(screen, 'review-shown')).toHaveText('store prompts shown: 1');
    await expect(await reveal(screen, 'review-prompt')).toBeVisible();
    await (await reveal(screen, 'review-moment-export_done', 'up')).tap();
    await expect(await reveal(screen, 'review-results')).toHaveText('results: ok, once_per_version');
    await expect(await reveal(screen, 'review-shown')).toHaveText('store prompts shown: 1');
    await expect(await reveal(screen, 'verdict-review', 'up')).toHaveText('PASS');
  });

  test('every cap and condition says why it held', async ({ device, screen }) => {
    for (const [index, moment, results] of CASES) {
      await openScenario(device, 'review-moments', index);
      await (await reveal(screen, `review-moment-${moment}`)).tap();
      await expect(await reveal(screen, 'review-results')).toHaveText(`results: ${results.join(', ')}`);
      await expect(await reveal(screen, 'review-shown')).toHaveText('store prompts shown: 0');
      await expect(screen.getByTestId('verdict')).toHaveText('PASS');
    }
  });

  test('old prompts fall out of the year', async ({ device, screen }) => {
    await openScenario(device, 'review-moments', 10);
    await (await reveal(screen, 'review-moment-export_done')).tap();
    await expect(await reveal(screen, 'review-shown')).toHaveText('store prompts shown: 1');
  });

  test('no review while an update blocks', async ({ device, screen }) => {
    await openScenario(device, 'review-update-pending', 0);
    await expect(screen.getByTestId('update-gate')).toBeVisible();
    await screen.getByTestId('gate-review-moment').tap();
    await expect(screen.getByTestId('gate-review-result')).toHaveText('review: update_pending');
    await expect(screen.getByTestId('verdict')).toHaveText('PASS');
    await openScenario(device, 'review-update-pending', 1);
    await expect(screen.getByTestId('update-gate')).toHaveCount(0);
    await (await reveal(screen, 'review-moment-export_done')).tap();
    await expect(await reveal(screen, 'review-shown')).toHaveText('store prompts shown: 1');
  });
});
