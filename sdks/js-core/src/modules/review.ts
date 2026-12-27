import { evaluateReview, ReviewPromptRecordFactory, type ReviewHistory, type ReviewReason } from '../evaluate';
import { SessionRecordFactory, type Module, type SessionRecord } from '../runtime';
import type { UpdatesApi } from './updates';

/** Why a review moment did or did not show the prompt: the evaluator's reason, or the module's own. */
export type ReviewMomentReason = ReviewReason | 'update_pending' | 'unavailable';

/** What `review.moment()` did. */
export interface ReviewMomentResult {
  shown: boolean;
  reason: ReviewMomentReason;
  /**
   * Whether the manifest decided this moment: it knows the moment and showed the prompt or held it
   * back (its caps, cooldown, a pending update). False when the manifest has no review section or
   * no such moment, or the store prompt is unavailable: then your own prompt, if any, may ask.
   */
  decided: boolean;
}

/**
 * Whether a reason means the manifest decided the moment (see `ReviewMomentResult.decided`).
 * A switch, so a new reason fails the build until it is placed.
 */
export function reviewDecided(reason: ReviewMomentReason): boolean {
  switch (reason) {
    case 'disabled':
    case 'unknown_moment':
    case 'unavailable':
      return false;
    case 'ok':
    case 'condition':
    case 'min_sessions':
    case 'min_days':
    case 'once_per_version':
    case 'cooldown':
    case 'yearly_cap':
    case 'update_pending':
      return true;
  }
}

export class ReviewMomentResultFactory {
  /** The store was asked for its review prompt. */
  static shown(): ReviewMomentResult {
    return { shown: true, reason: 'ok', decided: true };
  }

  /** No prompt: `reason` says why. */
  static skipped(reason: ReviewMomentReason): ReviewMomentResult {
    return { shown: false, reason, decided: reviewDecided(reason) };
  }
}

export interface ReviewApi {
  /**
   * Call where the user just did something worthwhile (`export_done`). Shows the store's review
   * prompt only when the manifest's moment allows it. Never ask a question before this.
   */
  moment(id: string): Promise<ReviewMomentResult>;
}

export function review(): Module<'review', ReviewApi> {
  return {
    key: 'review',
    // No `requires`: without a presenter (no expo-store-review, a desktop host) `moment()` answers
    // `unavailable` instead of `start()` failing, as the docs promise.
    create(rt) {
      return {
        async moment(id) {
          const done = (result: ReviewMomentResult) => {
            rt.emit('onReviewMoment', { moment: id, ...result });
            return result;
          };
          const skip = (reason: ReviewMomentReason) => done(ReviewMomentResultFactory.skipped(reason));
          if (!rt.started$.get()) return skip('disabled');
          if (rt.module<UpdatesApi>('updates')?.get().blocking) return skip('update_pending');
          // No record (storage lost it): count this launch as the first session.
          const session = (await rt.storage.get<SessionRecord>('session')) ?? SessionRecordFactory.first(rt.now());
          const prompts = (await rt.storage.get<ReviewHistory['prompts']>('review.prompts')) ?? [];
          const history: ReviewHistory = { ...session, prompts };
          const decision = evaluateReview(rt.manifest$.get(), rt.context(), rt.facts$.get(), id, history);
          if (!decision.show) return skip(decision.reason);
          const presenter = rt.port('reviewPresenter');
          const available = presenter
            ? await rt.within(1000, (async () => presenter.isAvailable())(), false, 'review.available', presenter.name)
            : false;
          if (!presenter || !available) return skip('unavailable');
          try {
            await presenter.request();
          } catch (err) {
            rt.error('review.request', err, presenter.name);
            return skip('unavailable');
          }
          await rt.storage.set('review.prompts', [...prompts, ReviewPromptRecordFactory.shown(rt.now(), rt.info().version)]);
          return done(ReviewMomentResultFactory.shown());
        },
      };
    },
  };
}
