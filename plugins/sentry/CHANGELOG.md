# @iauti/platform-sentry

## 0.8.0

### Patch Changes

- Updated dependencies [[`f02e735`](https://github.com/iauti/platform/commit/f02e735fffde836e8d22f1afb3cd366a470ff49d), [`a828a58`](https://github.com/iauti/platform/commit/a828a586955a9afd67a8261dcb9188a93fbe7a8f)]:
  - @iauti/platform@0.8.0

## 0.7.0

### Patch Changes

- Updated dependencies [[`fdf0734`](https://github.com/iauti/platform/commit/fdf0734e75647952160ce785a512398e7ae35b2e)]:
  - @iauti/platform@0.7.0

## 0.6.0

### Patch Changes

- Updated dependencies [[`011bae5`](https://github.com/iauti/platform/commit/011bae56d77da1434d9a535c7011013557c830ae)]:
  - @iauti/platform@0.6.0

## 0.5.0

### Minor Changes

- [#13](https://github.com/iauti/platform/pull/13) [`0807cfd`](https://github.com/iauti/platform/commit/0807cfdec985c40ee739da6e2cc055461293be65) Thanks [@gugell](https://github.com/gugell)! - Plug and play: less wiring in every app.
  
  - `@iauti/platform-sentry`: `sentryErrors()` now raises the feedback prompt only for **unhandled** errors (`mechanism.handled: false`); caught and logged errors are still linked to the next report. Pass `sentryErrors({ prompt: 'all' })` for the old behaviour (`prompt` on the plugin for `promptOnError: true`). New `errors.beforeSend(yourBeforeSend)` wraps your `beforeSend` and forwards what it keeps; `isUnhandledEvent(event)`.
  - `@iauti/platform`: `review.moment()` results carry `decided` (whether the manifest decided the moment, so the app's own prompt may ask when it did not) and `reviewDecided(reason)`. `syncPushToken(ops, source)` and `PushIdentityFactory` keep the server's push token in step with any push library. Feedback form rules: `promptScreenshot`, `PromptScreenshotFactory`, `startingKind`, `capturesScreenForOffer`, `unreadReplies`.
  - `@iauti/platform-react-native`: `startPlatform(ops, { push, refreshOnForeground })` starts once and, back in the foreground, refreshes the manifest, sends queued reports and fetches new replies. Headless hooks for your own screens: `useFeedbackEntry`, `useFeedbackPrompts`, `useFeedbackForm`, `useFeedbackThread`, `useNoticeOverlays`, and `offeredScreenshot$`.

### Patch Changes

- [#11](https://github.com/iauti/platform/pull/11) [`cc121d0`](https://github.com/iauti/platform/commit/cc121d05bcdd50b460e5ef23c7b2719b867a5155) Thanks [@gugell](https://github.com/gugell)! - Plugin contract shapes are built with named factories: `AttachmentFactory` (with `base64Bytes`), `SinkResultFactory`, `IdeaFactory` and `CapturedErrorFactory` in `@iauti/platform`, and `ReportUploadFactory` in `@iauti/platform-cloud`. The React Native, cloud, Supabase and Sentry plugins use them. No behaviour change.
- Updated dependencies [[`cc121d0`](https://github.com/iauti/platform/commit/cc121d05bcdd50b460e5ef23c7b2719b867a5155), [`cc121d0`](https://github.com/iauti/platform/commit/cc121d05bcdd50b460e5ef23c7b2719b867a5155), [`0807cfd`](https://github.com/iauti/platform/commit/0807cfdec985c40ee739da6e2cc055461293be65), [`cc121d0`](https://github.com/iauti/platform/commit/cc121d05bcdd50b460e5ef23c7b2719b867a5155)]:
  - @iauti/platform@0.5.0

## 0.4.0

### Patch Changes

- Updated dependencies [[`5aaac95`](https://github.com/iauti/platform/commit/5aaac95f02e7ed8dd7b1e189260c924ab12f4754)]:
  - @iauti/platform@0.4.0

## 0.3.4

### Patch Changes

- [`f97114c`](https://github.com/iauti/platform/commit/f97114c576e18af7ab09a48c2b668bdd296786b1) Thanks [@gugell](https://github.com/gugell)! - `sentryErrors()`: forward from your `beforeSend` the events you keep and pass it as `promptOnError: errors`, so an event `beforeSend` or sampling drops never raises the feedback prompt, and `linkEvents` links the last forwarded error instead of `Sentry.lastEventId()`. `promptOnError: true` is unchanged: its event processor runs before `beforeSend`, so use it only without a `beforeSend` filter. A listener that throws no longer rejects unhandled.

## 0.3.3

No changes in this release.

## 0.3.2

No changes in this release.

## 0.3.1

### Patch Changes

- [`09cc5d5`](https://github.com/iauti/platform/commit/09cc5d5e3fd0f0425e54ab180e8e3b8e761978de) Thanks [@gugell](https://github.com/gugell)! - `sentry(Sentry, …)` typechecks again with the real `@sentry/react-native` / `@sentry/browser` object: `addEventProcessor` (new in 0.3.0) now accepts any Sentry SDK's processor type. A type test against `@sentry/core` keeps it that way.

## 0.3.0

### Minor Changes

- [`fb8acd9`](https://github.com/iauti/platform/commit/fb8acd914c3c96e8686037149f49bfa891474807) Thanks [@gugell](https://github.com/gugell)! - Feedback after an error. The manifest setting `feedback.onError` (default `false`) lets
  `feedback.reportError(error, { eventId, source })` raise a prompt on the new `feedback.prompt$`
  (at most one per 5 minutes, `feedback({ errorCooldownMs })`); `dismissPrompt()` clears it. Only the
  error's type and the event id are kept, never the message or stack; a report sent while the prompt
  is up carries `trigger`, `error.name` and `sentry.event` in its (previewed) context. Shakes feed the
  same `prompt$`, `onShake` is unchanged. New `errorSource` port and `onFeedbackPrompt` hook.
  
  React Native: `useFeedbackTrigger(open)`, `useFeedbackPrompt()` and `PlatformErrorBoundary`.
  Sentry: `sentry(Sentry, { promptOnError: true })` reports every captured error event through an
  event processor, without changing it, and the report links to that event. Swift and Kotlin parse
  `feedback.onError` into their feedback config; prompting there is not implemented yet.

### Patch Changes

- Updated dependencies [[`fb8acd9`](https://github.com/iauti/platform/commit/fb8acd914c3c96e8686037149f49bfa891474807), [`069e447`](https://github.com/iauti/platform/commit/069e4471f035126fa4d09bce6852e9915181f63c)]:
  - @iauti/platform@0.3.0

## 0.2.1

No changes in this release.

## 0.2.0

### Patch Changes

- Updated dependencies [[`49c6b59`](https://github.com/iauti/platform/commit/49c6b59e39c1d66cd672e07e3a05a9278f3f41d0)]:
  - @iauti/platform@0.2.0

## 0.1.0

### Minor Changes

- [`648d65e`](https://github.com/iauti/platform/commit/648d65ea19990ebc7ec48092a6604d13ad2c9503) Thanks [@gugell](https://github.com/gugell)! - First public release on npm: the TypeScript core (update rules, notices, feedback, review moments,
  plugin API), the React Native / Expo SDK, and the Cloud, Sentry, Firebase and Supabase plugins.

### Patch Changes

- Updated dependencies [[`648d65e`](https://github.com/iauti/platform/commit/648d65ea19990ebc7ec48092a6604d13ad2c9503), [`89cfdf8`](https://github.com/iauti/platform/commit/89cfdf8b18d366b66e4ca20f0f7b5786f132479c)]:
  - @iauti/platform@0.1.0
