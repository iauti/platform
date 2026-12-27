/**
 * The plugin takes your `Sentry` object: the real SDK's types must fit `SentryLike` (0.3.0's
 * `addEventProcessor` type did not, so `sentry(Sentry, …)` failed to typecheck in apps).
 * `@sentry/core` is what `@sentry/react-native` and `@sentry/browser` re-export.
 */
import * as SentryCore from '@sentry/core';
import { describe, expect, it } from 'vitest';
import { sentry, type SentryLike } from '../src/index';

describe('SentryLike', () => {
  it('accepts the real Sentry SDK', () => {
    const real: SentryLike = SentryCore;
    expect(sentry(real, { promptOnError: true }).name).toBeTruthy();
  });
});
