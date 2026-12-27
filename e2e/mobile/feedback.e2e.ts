import { describe, expect, openScenario, reveal, test } from './harness.ts';

describe('feedback', { tags: ['feedback'] }, () => {
  test('send with a screenshot: preview, sent, one request', async ({ device, screen }) => {
    await openScenario(device, 'feedback-send');
    await (await reveal(screen, 'feedback-message')).fill('Export button does nothing');
    await device.dismissKeyboard();
    await (await reveal(screen, 'feedback-screenshot')).tap();
    await expect(await reveal(screen, 'feedback-screenshot-bytes')).toContainText('bytes');
    await (await reveal(screen, 'feedback-preview')).tap();
    await expect(await reveal(screen, 'feedback-preview-json')).toContainText('Export button does nothing');
    await (await reveal(screen, 'feedback-send', 'up')).tap();
    await expect(await reveal(screen, 'feedback-result')).toHaveText('result: sent');
    await expect(screen.getByTestId('feedback-pending')).toHaveText('pending: 0');
    await expect(await reveal(screen, 'transport-requests')).toHaveText('requests: 1');
    await expect(await reveal(screen, 'transport-log-1')).toContainText('200 · bug · 1 attachment(s)');
  });

  test('offline: queued, kept while offline, delivered after the backoff', async ({ device, screen }) => {
    await openScenario(device, 'feedback-offline');
    await (await reveal(screen, 'transport-offline')).tap();
    await (await reveal(screen, 'feedback-message', 'up')).fill('Crash on export');
    await device.dismissKeyboard();
    await (await reveal(screen, 'feedback-send')).tap();
    await expect(await reveal(screen, 'feedback-result')).toHaveText('result: queued');
    await expect(screen.getByTestId('feedback-pending')).toHaveText('pending: 1');
    await (await reveal(screen, 'feedback-flush')).tap();
    await expect(await reveal(screen, 'feedback-pending', 'up')).toHaveText('pending: 1');
    await (await reveal(screen, 'transport-ok')).tap();
    await screen.getByTestId('clock-advance').tap();
    await expect(screen.getByTestId('clock-offset')).toHaveText('clock +60 min');
    await screen.getByTestId('feedback-flush').tap();
    await expect(await reveal(screen, 'feedback-pending', 'up')).toHaveText('pending: 0');
    await expect(await reveal(screen, 'transport-requests')).toHaveText('requests: 2');
  });

  test('429 retries, 413 and 415 drop, validation, error prompts: scripted steps', async ({ device, screen }) => {
    for (const [scenario, index] of [
      ['feedback-429', 0],
      ['feedback-drop', 0],
      ['feedback-drop', 1],
      ['feedback-validation', 0],
      ['feedback-on-error', 0],
      ['feedback-on-error', 1],
      ['feedback-on-error', 2],
    ] as const) {
      await openScenario(device, scenario, index);
      await (await reveal(screen, 'steps-run')).tap();
      await expect(await reveal(screen, 'verdict-steps')).toHaveText('PASS', { timeout: 20_000 });
      await expect(screen.getByTestId('verdict')).toHaveText('PASS');
    }
  });

  test('settings: defaults, configured, off', async ({ device, screen }) => {
    await openScenario(device, 'feedback-config', 2);
    await expect(await reveal(screen, 'feedback-config')).toContainText('email hidden');
    await expect(screen.getByTestId('feedback-email')).toHaveCount(0);
    await expect(screen.getByTestId('feedback-kind-idea')).toHaveCount(0);
    for (const index of [0, 1, 2, 3, 4, 5]) {
      await openScenario(device, 'feedback-config', index);
      await (await reveal(screen, 'steps-run')).tap();
      await expect(await reveal(screen, 'verdict-steps')).toHaveText('PASS');
      await expect(screen.getByTestId('verdict')).toHaveText('PASS');
      if (index >= 3) await expect(await reveal(screen, 'feedback-off', 'up')).toBeVisible();
    }
  });
});

describe('reply threads', { tags: ['threads'] }, () => {
  test('send a question, read the team reply, answer, mark read', async ({ device, screen }) => {
    await openScenario(device, 'threads');
    // Start from empty storage: thread ids and the clock are fixed, so a "seen" mark left by an
    // earlier run (kept on a real iPhone, where reinstalling keeps app data) hides the reply.
    await screen.getByTestId('harness-reset').tap();
    await (await reveal(screen, 'feedback-kind-question')).tap();
    await screen.getByTestId('feedback-message').fill('Can I export to PDF?');
    await device.dismissKeyboard();
    await (await reveal(screen, 'feedback-send')).tap();
    await expect(await reveal(screen, 'feedback-result')).toHaveText('result: sent');
    await (await reveal(screen, 'threads-refresh')).tap();
    await expect(await reveal(screen, 'threads-count')).toHaveText('threads: 1');
    await expect(await reveal(screen, 'thread-0-unread')).toHaveText('unread 1');
    await (await reveal(screen, 'thread-0')).tap();
    await reveal(screen, 'thread-message-1');
    await expect(screen.getByText(/ships in 2\.1/)).toBeVisible();
    await expect(screen.getByText(/Open a document/)).toBeVisible();
    await (await reveal(screen, 'thread-reply-input')).fill('Thanks, found it');
    await device.dismissKeyboard();
    await (await reveal(screen, 'thread-reply-send')).tap();
    await reveal(screen, 'thread-message-2');
    await expect(screen.getByText('Thanks, found it')).toBeVisible();
    await (await reveal(screen, 'thread-mark-read')).tap();
    await expect(await reveal(screen, 'thread-0-unread', 'up')).toHaveText('unread 0');
  });
});
