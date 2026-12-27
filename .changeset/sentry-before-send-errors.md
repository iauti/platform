---
'@iauti/platform-sentry': patch
---

`sentryErrors()`: forward from your `beforeSend` the events you keep and pass it as `promptOnError: errors`, so an event `beforeSend` or sampling drops never raises the feedback prompt, and `linkEvents` links the last forwarded error instead of `Sentry.lastEventId()`. `promptOnError: true` is unchanged: its event processor runs before `beforeSend`, so use it only without a `beforeSend` filter. A listener that throws no longer rejects unhandled.
