---
'@iauti/platform': minor
'@iauti/platform-react-native': minor
'@iauti/platform-sentry': minor
---

Plug and play: less wiring in every app.

- `@iauti/platform-sentry`: `sentryErrors()` now raises the feedback prompt only for **unhandled** errors (`mechanism.handled: false`); caught and logged errors are still linked to the next report. Pass `sentryErrors({ prompt: 'all' })` for the old behaviour (`prompt` on the plugin for `promptOnError: true`). New `errors.beforeSend(yourBeforeSend)` wraps your `beforeSend` and forwards what it keeps; `isUnhandledEvent(event)`.
- `@iauti/platform`: `review.moment()` results carry `decided` (whether the manifest decided the moment, so the app's own prompt may ask when it did not) and `reviewDecided(reason)`. `syncPushToken(ops, source)` and `PushIdentityFactory` keep the server's push token in step with any push library. Feedback form rules: `promptScreenshot`, `PromptScreenshotFactory`, `startingKind`, `capturesScreenForOffer`, `unreadReplies`.
- `@iauti/platform-react-native`: `startPlatform(ops, { push, refreshOnForeground })` starts once and, back in the foreground, refreshes the manifest, sends queued reports and fetches new replies. Headless hooks for your own screens: `useFeedbackEntry`, `useFeedbackPrompts`, `useFeedbackForm`, `useFeedbackThread`, `useNoticeOverlays`, and `offeredScreenshot$`.
