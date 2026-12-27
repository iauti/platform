import { evaluateReview, type ReviewHistory, type ReviewReason } from '../evaluate';
import type { Module } from '../runtime';
import type { UpdatesApi } from './updates';

export interface ReviewApi {
  /**
   * Call where the user just did something worthwhile (`export_done`). Shows the store's review
   * prompt only when the manifest's moment allows it. Never ask a question before this.
   */
  moment(id: string): Promise<{ shown: boolean; reason: ReviewReason | 'update_pending' | 'unavailable' }>;
}

export function review(): Module<'review', ReviewApi> {
  return {
    key: 'review',
    // No `requires`: without a presenter (no expo-store-review, a desktop host) `moment()` answers
    // `unavailable` instead of `start()` failing, as the docs promise.
    create(rt) {
      return {
        async moment(id) {
          const done = (shown: boolean, reason: ReviewReason | 'update_pending' | 'unavailable') => {
            rt.emit('onReviewMoment', { moment: id, shown, reason });
            return { shown, reason };
          };
          if (!rt.started$.get()) return done(false, 'disabled');
          if (rt.module<UpdatesApi>('updates')?.get().blocking) return done(false, 'update_pending');
          const session = (await rt.storage.get<{ sessions: number; firstSeenAt: number }>('session')) ?? {
            sessions: 1,
            firstSeenAt: rt.now(),
          };
          const prompts = (await rt.storage.get<ReviewHistory['prompts']>('review.prompts')) ?? [];
          const history: ReviewHistory = { ...session, prompts };
          const decision = evaluateReview(rt.manifest$.get(), rt.context(), rt.facts$.get(), id, history);
          if (!decision.show) return done(false, decision.reason);
          const presenter = rt.port('reviewPresenter');
          const available = presenter
            ? await rt.within(1000, (async () => presenter.isAvailable())(), false, 'review.available', presenter.name)
            : false;
          if (!presenter || !available) return done(false, 'unavailable');
          try {
            await presenter.request();
          } catch (err) {
            rt.error('review.request', err, presenter.name);
            return done(false, 'unavailable');
          }
          await rt.storage.set('review.prompts', [
            ...prompts,
            { at: rt.now(), version: rt.info().version },
          ]);
          return done(true, 'ok');
        },
      };
    },
  };
}
