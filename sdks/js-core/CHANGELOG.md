# @iauti/platform

## 0.8.0

### Minor Changes

- [#19](https://github.com/iauti/platform/pull/19) [`f02e735`](https://github.com/iauti/platform/commit/f02e735fffde836e8d22f1afb3cd366a470ff49d) Thanks [@gugell](https://github.com/gugell)! - Android no longer has to ask for an update Google Play does not have yet. `playUpdates()` (React Native, with `expo-in-app-updates`) and `playUpdatePlugin(context)` (Kotlin, new artifact `com.iautilabs.platform:update`) ask Play In-App Updates, and a recommended or required update waits until Play has one for this device and account. When Play cannot tell, the manifest decides alone. `updates.check()` now asks the store again while an update is held back; before, the first "not ready" answer stuck until the next launch.
  
  With a store source installed, a recommended or required update now waits for the store's first answer (at most 3 s in TypeScript) in every SDK, so a prompt no longer shows and vanishes. `block` still shows at once. TypeScript also asks the store when the manifest comes from the cache (not modified), and Swift asks again on refresh while an update is held back.

- [#17](https://github.com/iauti/platform/pull/17) [`a828a58`](https://github.com/iauti/platform/commit/a828a586955a9afd67a8261dcb9188a93fbe7a8f) Thanks [@gugell](https://github.com/gugell)! - React Native hooks: one shake calls `useShakeToReport` once even with an inline callback, hooks that need a missing module say which `.with()` to add, and `useThreads()` keeps the same empty array without the feedback module. Declare your client once in `Register` and `usePlatform()` is typed without a type argument (`usePlatform<T>()` is deprecated). New `useUpdatesModule()`, `useNoticesModule()` and `useFeedbackModule()`, and named types for what the hooks return. `PlatformErrorBoundary` passes an error thrown by its `onError` to the client's `onError`.
  
  **Breaking:** `useNotices()` returns `getText(notice)` instead of `text(notice)`, so it no longer clashes with `useUpdate().text`, which is a value.

## 0.7.0

### Minor Changes

- [`fdf0734`](https://github.com/iauti/platform/commit/fdf0734e75647952160ce785a512398e7ae35b2e) Thanks [@gugell](https://github.com/gugell)! - Update screens can show an image and always say why. Set `image` (an https URL) on a platform or a rule in the manifest and the update prompt shows it above the title; `<UpdatePrompt image={…} />` sets the app's own default. With no title and no body in the manifest, the prompt now shows the SDK's title and a short explanation (`recommendedBody`, `requiredBody`, `blockedBody` in en, de, ro and ru). Same behaviour in the Swift and Android SDKs.

## 0.6.0

### Minor Changes

- [`011bae5`](https://github.com/iauti/platform/commit/011bae56d77da1434d9a535c7011013557c830ae) Thanks [@gugell](https://github.com/gugell)! - `@iauti/platform-cloud` talks to IAUTI Platform Cloud on its own domain by default (`https://api.iautilabs.com/functions/v1/platform-api`); `host` still overrides it. React Native ships `<UpdatePrompt />`, the ready-made update UI (recommended: a dialog with Update and Later; required and block: a full-screen modal), in en, de, ro and ru like the native SDKs. Without a `storage` option it now falls back to `@react-native-async-storage/async-storage` (Expo Go) when react-native-mmkv is missing, and warns once in release builds too when only memory is left. Update opens the app's own store page when the manifest has no `storeUrl`: `market://` then the Play website on Android, `itms-apps://apps.apple.com/app/id<appStoreId>` on iOS (new `AppInfo.appStoreId`, read from `expoConfig.ios.appStoreUrl` in React Native). A tapped update reminder without a store link does the same: `openStoreFromNotification(payload)` opens the app's own store page, and `openUpdateFromNotification` takes a list of fallback links tried in order.

## 0.5.0

### Minor Changes

- [#13](https://github.com/iauti/platform/pull/13) [`0807cfd`](https://github.com/iauti/platform/commit/0807cfdec985c40ee739da6e2cc055461293be65) Thanks [@gugell](https://github.com/gugell)! - Plug and play: less wiring in every app.
  
  - `@iauti/platform-sentry`: `sentryErrors()` now raises the feedback prompt only for **unhandled** errors (`mechanism.handled: false`); caught and logged errors are still linked to the next report. Pass `sentryErrors({ prompt: 'all' })` for the old behaviour (`prompt` on the plugin for `promptOnError: true`). New `errors.beforeSend(yourBeforeSend)` wraps your `beforeSend` and forwards what it keeps; `isUnhandledEvent(event)`.
  - `@iauti/platform`: `review.moment()` results carry `decided` (whether the manifest decided the moment, so the app's own prompt may ask when it did not) and `reviewDecided(reason)`. `syncPushToken(ops, source)` and `PushIdentityFactory` keep the server's push token in step with any push library. Feedback form rules: `promptScreenshot`, `PromptScreenshotFactory`, `startingKind`, `capturesScreenForOffer`, `unreadReplies`.
  - `@iauti/platform-react-native`: `startPlatform(ops, { push, refreshOnForeground })` starts once and, back in the foreground, refreshes the manifest, sends queued reports and fetches new replies. Headless hooks for your own screens: `useFeedbackEntry`, `useFeedbackPrompts`, `useFeedbackForm`, `useFeedbackThread`, `useNoticeOverlays`, and `offeredScreenshot$`.

### Patch Changes

- [#11](https://github.com/iauti/platform/pull/11) [`cc121d0`](https://github.com/iauti/platform/commit/cc121d05bcdd50b460e5ef23c7b2719b867a5155) Thanks [@gugell](https://github.com/gugell)! - The update, review and start engines build their results with named factories instead of inline literals: `UpdateResultFactory`, `ReviewDecisionFactory`, `ReviewMomentResultFactory`, `ReviewPromptRecordFactory`, `StartResultFactory`, `SessionRecordFactory` and `EvalContextFactory`, exported along with the shapes they build (`ReviewDecision`, `ReviewMomentResult`, `ReviewMomentReason`, `ReviewPromptRecord`, `SessionRecord`). No behaviour change.

- [#11](https://github.com/iauti/platform/pull/11) [`cc121d0`](https://github.com/iauti/platform/commit/cc121d05bcdd50b460e5ef23c7b2719b867a5155) Thanks [@gugell](https://github.com/gugell)! - The feedback module builds prompts, submit results, reply threads and the report's `app` and `update` parts with named factories: `FeedbackPromptFactory`, `SubmitResultFactory`, `ThreadFactory`, `ReportAppFactory` and `ReportUpdateFactory`, exported with the new names `FeedbackPromptError`, `SubmitInvalidReason` and `ReportUpdate`. No behaviour change.

- [#11](https://github.com/iauti/platform/pull/11) [`cc121d0`](https://github.com/iauti/platform/commit/cc121d05bcdd50b460e5ef23c7b2719b867a5155) Thanks [@gugell](https://github.com/gugell)! - Plugin contract shapes are built with named factories: `AttachmentFactory` (with `base64Bytes`), `SinkResultFactory`, `IdeaFactory` and `CapturedErrorFactory` in `@iauti/platform`, and `ReportUploadFactory` in `@iauti/platform-cloud`. The React Native, cloud, Supabase and Sentry plugins use them. No behaviour change.

## 0.4.0

### Minor Changes

- [`5aaac95`](https://github.com/iauti/platform/commit/5aaac95f02e7ed8dd7b1e189260c924ab12f4754) Thanks [@gugell](https://github.com/gugell)! - Feedback triggers are configurable (spec §9.1): `feedback.triggers` sets for `shake`, `error` and the new `screenshot` (a system screenshot) whether the app asks first or opens the form straight away, whether the screen is attached when it fires (the user can remove it), the kind to start on, and whether users can switch the trigger off on their device. The old `shake` / `onError` booleans still mean "ask". New: `feedback.switches$`, `triggerEnabled`, `setTriggerEnabled`, `trigger()`, prompt `action` / `kind` / `screenshot` / `screenshotMode`, `useFeedbackSwitches`, and `expo-screen-capture` as an optional peer for the screenshot trigger. The Swift and Kotlin SDKs and their ready-made forms (thumbnail with remove, the user's switches) follow the same rules, and the dashboard edits each trigger.

## 0.3.4

### Patch Changes

- [`7b09ee0`](https://github.com/iauti/platform/commit/7b09ee05393ec7b7404eff01bafd857560703e40) Thanks [@gugell](https://github.com/gugell)! - The Swift and Kotlin UI modules ship their own text in English, German, Romanian and Russian: a String Catalog in `IautiPlatformUI` and `iauti_platform_*` string resources in `com.iautilabs.platform:ui`, following the app's language. The strings types still take your own text; on Android an empty field now means the SDK's text, and `platformNotices`/`PlatformNotices` take an optional close label.

## 0.3.3

### Patch Changes

- [`9499171`](https://github.com/iauti/platform/commit/9499171951c5f59483728f11b7b3860e99e68012) Thanks [@gugell](https://github.com/gugell)! - Feedback prompts are in the spec (§9.1) with shared conformance cases (`feedback-prompt.json`), and the Swift and Kotlin SDKs now raise them too: `reportError`, shake, `dismissPrompt`, the Sentry `promptOnError` forwarder and a ready prompt in the UI modules.

## 0.3.2

No changes in this release.

## 0.3.1

No changes in this release.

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

- [`069e447`](https://github.com/iauti/platform/commit/069e4471f035126fa4d09bce6852e9915181f63c) Thanks [@gugell](https://github.com/gugell)! - `review()` no longer makes `start()` fail when no review presenter is installed (no `expo-store-review`, or a host without store reviews): `moment()` answers `unavailable`, as documented.

## 0.2.1

No changes in this release.

## 0.2.0

### Minor Changes

- [`49c6b59`](https://github.com/iauti/platform/commit/49c6b59e39c1d66cd672e07e3a05a9278f3f41d0) Thanks [@gugell](https://github.com/gugell)! - Update reminders by push: `identify({ pushTokenType })` says which service issued the token
  (`apns`, `fcm`, `expo`), and `updateFromNotification` / `openUpdateFromNotification` (React
  Native: `openStoreFromNotification`) open the store when the user taps an update reminder.

## 0.1.0

### Minor Changes

- [`648d65e`](https://github.com/iauti/platform/commit/648d65ea19990ebc7ec48092a6604d13ad2c9503) Thanks [@gugell](https://github.com/gugell)! - First public release on npm: the TypeScript core (update rules, notices, feedback, review moments,
  plugin API), the React Native / Expo SDK, and the Cloud, Sentry, Firebase and Supabase plugins.

### Patch Changes

- [`89cfdf8`](https://github.com/iauti/platform/commit/89cfdf8b18d366b66e4ca20f0f7b5786f132479c) Thanks [@gugell](https://github.com/gugell)! - Feedback reports carry the install source in `app.installSource`. The Cloud plugin sends only the
  attachments the API takes (up to 3 PNG/JPEG/WebP images of up to 5 MB), keeps a rate-limited
  report (429) queued and drops one the API refuses as too large (413/415). Numbered list items in
  `PlatformText` line up whatever the marker width.
