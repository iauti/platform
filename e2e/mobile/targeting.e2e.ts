import { describe, expect, openScenario, reveal, test } from './harness.ts';

/** [case index, outcome, rule] for every case; blocking outcomes are checked on the gate. */
const CASES: Record<string, Array<[number, string, string | null]>> = {
  'targeting-version': [
    [0, 'required', 'old-builds'],
    [1, 'none', null],
    [2, 'notice', 'ios15'],
    [3, 'none', null],
    [4, 'block', 'bad'],
    [5, 'notice', null],
  ],
  'targeting-region-source-window': [
    [0, 'notice', 'de-notice'],
    [1, 'recommended', 'window'],
    [2, 'none', 'quiet-1.4'],
    [3, 'none', null],
  ],
  'targeting-rollout': [
    [0, 'recommended', 'nudge-half'],
    [1, 'none', 'quiet-1.4'],
    [2, 'notice', 'all'],
    [3, 'none', null],
    [4, 'notice', 'allow'],
  ],
  'targeting-facts': [
    [0, 'required', 'pro-required'],
    [1, 'notice', 'not-pro'],
    [2, 'none', null],
    [3, 'none', null],
    [4, 'notice', 'no-plan'],
    [5, 'notice', null],
    [6, 'notice', null],
  ],
};

describe('targeting', { tags: ['targeting'] }, () => {
  for (const [scenario, cases] of Object.entries(CASES)) {
    test(`${scenario}: every case matches the evaluator`, async ({ device, screen }) => {
      for (const [index, outcome, rule] of cases) {
        await openScenario(device, scenario, index);
        await expect(screen.getByTestId('verdict')).toHaveText('PASS');
        if (outcome === 'required' || outcome === 'block') {
          await expect(screen.getByTestId('update-gate-outcome')).toContainText(`${outcome} · `);
          if (rule) await expect(screen.getByTestId('update-gate-outcome')).toContainText(rule);
          continue;
        }
        await expect(await reveal(screen, 'act-outcome')).toHaveText(outcome);
        if (rule) await expect(await reveal(screen, 'act-ruleId')).toHaveText(rule);
        await expect(await reveal(screen, 'verdict-update')).toHaveText('PASS');
      }
    });
  }

  test('rollout buckets are shown for the install', async ({ device, screen }) => {
    await openScenario(device, 'targeting-rollout', 0);
    await expect(await reveal(screen, 'bucket-nudge-half')).toContainText('371');
    await openScenario(device, 'targeting-rollout', 1);
    await expect(await reveal(screen, 'bucket-nudge-half')).toContainText('8466');
  });
});
