import { agentModel } from '../support/model.ts';
import { describe, expect, openScenario, test } from './harness.ts';

describe('agent checks', { tags: ['agent'] }, () => {
  test.skipIf(!agentModel)('the agent opens a scenario from the list and dismisses the banner', async ({ agent, app, screen }) => {
    await app.open();
    await agent.act('Open the "Recommended update" scenario from the list');
    await expect(screen.getByTestId('scenario-title')).toHaveText('Recommended update');
    await agent.act('Dismiss the update banner with "Later"');
    await expect(screen.getByTestId('update-no-prompt')).toHaveText('Prompt dismissed ("Later").');
  });

  test.skipIf(!agentModel)('the agent reads the kill-switch gate', async ({ agent, device }) => {
    await openScenario(device, 'update-kill-switch');
    await agent.assert('A full-screen update gate blocks the app and offers a button to open the store');
  });
});
