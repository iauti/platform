/**
 * Rules a feedback form needs on any platform: which screenshot a prompt brings, which kind the
 * form starts on, and how many team replies are unread. No UI and no copy: your form draws them.
 */
import type { Attachment } from './plugin';
import type { FeedbackKind } from './manifest';
import type { FeedbackPrompt, Thread } from './modules/feedback';

/** The screen the form starts with, and whether it is attached already. */
export interface PromptScreenshot {
  screenshot: Attachment | null;
  attached: boolean;
}

/** Builds `PromptScreenshot` values. */
export class PromptScreenshotFactory {
  /** No screenshot: the trigger takes none, or the form was opened by hand. */
  static none(): PromptScreenshot {
    return { screenshot: null, attached: false };
  }

  /** Attached from the start; the user can take it off. */
  static attached(screenshot: Attachment): PromptScreenshot {
    return { screenshot, attached: true };
  }

  /** Offered: sent only if the user switches it on. */
  static offered(screenshot: Attachment | null): PromptScreenshot {
    return { screenshot, attached: false };
  }
}

/**
 * The screenshot a prompt hands the form (manifest `feedback.triggers.<t>.screenshot`): `attach`
 * brings the screen the SDK captured, already attached (the user can remove it); `offer` brings
 * the one captured before the form opened (`offered`), attached only if the user switches it on;
 * `off`, or no prompt (opened by hand), brings none.
 */
export function promptScreenshot(prompt: FeedbackPrompt | null, offered: Attachment | null): PromptScreenshot {
  switch (prompt?.screenshotMode) {
    case 'attach':
      return prompt.screenshot ? PromptScreenshotFactory.attached(prompt.screenshot) : PromptScreenshotFactory.none();
    case 'offer':
      return PromptScreenshotFactory.offered(offered);
    case 'off':
    case undefined:
      return PromptScreenshotFactory.none();
  }
}

/** Whether the app captures the screen before its question or form covers it (the SDK does it for `attach`). */
export const capturesScreenForOffer = (prompt: FeedbackPrompt): boolean => prompt.screenshotMode === 'offer';

/** The kind the form starts on: the trigger's, when the manifest offers it, else the first offered. */
export function startingKind(prompt: FeedbackPrompt | null, kinds: readonly FeedbackKind[]): FeedbackKind | undefined {
  return prompt?.kind && kinds.includes(prompt.kind) ? prompt.kind : kinds[0];
}

/** Team replies the user has not read yet, across every conversation. */
export const unreadReplies = (threads: readonly Thread[]): number => threads.reduce((sum, thread) => sum + thread.unread, 0);
