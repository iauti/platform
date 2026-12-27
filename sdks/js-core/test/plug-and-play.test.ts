import { describe, expect, it } from 'vitest';
import {
  AttachmentFactory,
  capturesScreenForOffer,
  promptScreenshot,
  PromptScreenshotFactory,
  PushIdentityFactory,
  startingKind,
  syncPushToken,
  unreadReplies,
  type FeedbackPrompt,
  type Identity,
  type Thread,
} from '../src';

const shot = AttachmentFactory.screenshot('aGk=');
const prompt = (over: Partial<FeedbackPrompt>): FeedbackPrompt => ({ trigger: 'shake', action: 'ask', screenshotMode: 'off', ...over }) as FeedbackPrompt;
const tick = () => new Promise((r) => setTimeout(r, 0));

describe('feedback form rules', () => {
  it('a prompt brings its screenshot attached, offered or not at all', () => {
    expect(promptScreenshot(prompt({ screenshotMode: 'attach', screenshot: shot }), null)).toEqual(PromptScreenshotFactory.attached(shot));
    expect(promptScreenshot(prompt({ screenshotMode: 'attach' }), shot)).toEqual(PromptScreenshotFactory.none());
    expect(promptScreenshot(prompt({ screenshotMode: 'offer' }), shot)).toEqual({ screenshot: shot, attached: false });
    expect(promptScreenshot(prompt({ screenshotMode: 'off' }), shot)).toEqual(PromptScreenshotFactory.none());
    expect(promptScreenshot(null, shot)).toEqual(PromptScreenshotFactory.none());
    expect(capturesScreenForOffer(prompt({ screenshotMode: 'offer' }))).toBe(true);
    expect(capturesScreenForOffer(prompt({ screenshotMode: 'attach' }))).toBe(false);
  });

  it('starts on the trigger kind when offered, else the first kind', () => {
    expect(startingKind(prompt({ kind: 'bug' }), ['idea', 'bug'])).toBe('bug');
    expect(startingKind(prompt({ kind: 'bug' }), ['idea'])).toBe('idea');
    expect(startingKind(null, [])).toBeUndefined();
  });

  it('counts unread replies across threads', () => {
    expect(unreadReplies([{ unread: 2 }, { unread: 0 }, { unread: 1 }] as Thread[])).toBe(3);
    expect(unreadReplies([])).toBe(0);
  });
});

describe('syncPushToken', () => {
  it('sends the current token, every change, and clears it when it goes away', async () => {
    const sent: Identity[] = [];
    let listener: ((t: string | null) => void) | undefined;
    let stopped = false;
    const off = syncPushToken(
      { identify: async (i) => void sent.push(i) },
      {
        type: 'apns',
        current: async () => 'tok-1',
        subscribe: (l) => {
          listener = l;
          return () => void (stopped = true);
        },
      },
    );
    await tick();
    listener?.('tok-2');
    listener?.(null);
    expect(sent).toEqual([
      PushIdentityFactory.registered('tok-1', 'apns'),
      { pushToken: 'tok-2', pushTokenType: 'apns' },
      { pushToken: '' },
    ]);
    off();
    expect(stopped).toBe(true);
  });

  it('sends nothing without a token and never throws on a failing source or server', async () => {
    const sent: Identity[] = [];
    syncPushToken({ identify: async (i) => void sent.push(i) }, { type: 'fcm', current: () => null });
    syncPushToken({ identify: () => Promise.reject(new Error('down')) }, { type: 'fcm', current: () => 'x' });
    const off = syncPushToken(
      { identify: async () => undefined },
      {
        type: 'fcm',
        current: () => Promise.reject(new Error('no lib')),
        subscribe: () => {
          throw new Error('broken');
        },
      },
    );
    await tick();
    expect(sent).toEqual([]);
    expect(off).not.toThrow();
  });
});
