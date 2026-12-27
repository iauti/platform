# @iauti/platform-react-native

## 0.4.0

### Minor Changes

- [`5aaac95`](https://github.com/iauti/platform/commit/5aaac95f02e7ed8dd7b1e189260c924ab12f4754) Thanks [@gugell](https://github.com/gugell)! - Feedback triggers are configurable (spec §9.1): `feedback.triggers` sets for `shake`, `error` and the new `screenshot` (a system screenshot) whether the app asks first or opens the form straight away, whether the screen is attached when it fires (the user can remove it), the kind to start on, and whether users can switch the trigger off on their device. The old `shake` / `onError` booleans still mean "ask". New: `feedback.switches$`, `triggerEnabled`, `setTriggerEnabled`, `trigger()`, prompt `action` / `kind` / `screenshot` / `screenshotMode`, `useFeedbackSwitches`, and `expo-screen-capture` as an optional peer for the screenshot trigger. The Swift and Kotlin SDKs and their ready-made forms (thumbnail with remove, the user's switches) follow the same rules, and the dashboard edits each trigger.

### Patch Changes

- Updated dependencies [[`5aaac95`](https://github.com/iauti/platform/commit/5aaac95f02e7ed8dd7b1e189260c924ab12f4754)]:
  - @iauti/platform@0.4.0

## 0.3.4

### Patch Changes

- Updated dependencies [[`7b09ee0`](https://github.com/iauti/platform/commit/7b09ee05393ec7b7404eff01bafd857560703e40)]:
  - @iauti/platform@0.3.4

## 0.3.3

### Patch Changes

- Updated dependencies [[`9499171`](https://github.com/iauti/platform/commit/9499171951c5f59483728f11b7b3860e99e68012)]:
  - @iauti/platform@0.3.3

## 0.3.2

### Patch Changes

- [`ad621f2`](https://github.com/iauti/platform/commit/ad621f28cc22739dd07ea465c7ef413976555708) Thanks [@gugell](https://github.com/gugell)! - Apps bundle again with 0.3.x: `PlatformErrorBoundary` used a `declare` class field, which the React Native / Expo Babel preset rejects, so Metro failed on `src/react.tsx`. A test now compiles every source file with `babel-preset-expo`.
- Updated dependencies []:
  - @iauti/platform@0.3.2

## 0.3.1

### Patch Changes

- Updated dependencies []:
  - @iauti/platform@0.3.1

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

### Patch Changes

- [`31249c4`](https://github.com/iauti/platform/commit/31249c4a9b6017f9f8d31f7f2610e827c169995d) Thanks [@gugell](https://github.com/gugell)! - Release builds no longer crash on start when an optional Expo module's JavaScript is installed but
  its native side is not linked (common in monorepos, or when another package pulls it in): the
  platform now checks that `expo-application`, `expo-localization`, `expo-sensors`,
  `expo-store-review` and `react-native-view-shot` are registered natively before loading them.
- Updated dependencies []:
  - @iauti/platform@0.2.1

## 0.2.0

### Minor Changes

- [`49c6b59`](https://github.com/iauti/platform/commit/49c6b59e39c1d66cd672e07e3a05a9278f3f41d0) Thanks [@gugell](https://github.com/gugell)! - Update reminders by push: `identify({ pushTokenType })` says which service issued the token
  (`apns`, `fcm`, `expo`), and `updateFromNotification` / `openUpdateFromNotification` (React
  Native: `openStoreFromNotification`) open the store when the user taps an update reminder.

### Patch Changes

- Updated dependencies [[`49c6b59`](https://github.com/iauti/platform/commit/49c6b59e39c1d66cd672e07e3a05a9278f3f41d0)]:
  - @iauti/platform@0.2.0

## 0.1.0

### Minor Changes

- [`648d65e`](https://github.com/iauti/platform/commit/648d65ea19990ebc7ec48092a6604d13ad2c9503) Thanks [@gugell](https://github.com/gugell)! - First public release on npm: the TypeScript core (update rules, notices, feedback, review moments,
  plugin API), the React Native / Expo SDK, and the Cloud, Sentry, Firebase and Supabase plugins.

### Patch Changes

- [`89cfdf8`](https://github.com/iauti/platform/commit/89cfdf8b18d366b66e4ca20f0f7b5786f132479c) Thanks [@gugell](https://github.com/gugell)! - Feedback reports carry the install source in `app.installSource`. The Cloud plugin sends only the
  attachments the API takes (up to 3 PNG/JPEG/WebP images of up to 5 MB), keeps a rate-limited
  report (429) queued and drops one the API refuses as too large (413/415). Numbered list items in
  `PlatformText` line up whatever the marker width.
- Updated dependencies [[`648d65e`](https://github.com/iauti/platform/commit/648d65ea19990ebc7ec48092a6604d13ad2c9503), [`89cfdf8`](https://github.com/iauti/platform/commit/89cfdf8b18d366b66e4ca20f0f7b5786f132479c)]:
  - @iauti/platform@0.1.0
