# @iauti/platform-cloud

## 0.8.0

### Patch Changes

- Updated dependencies [[`f02e735`](https://github.com/iauti/platform/commit/f02e735fffde836e8d22f1afb3cd366a470ff49d), [`a828a58`](https://github.com/iauti/platform/commit/a828a586955a9afd67a8261dcb9188a93fbe7a8f)]:
  - @iauti/platform@0.8.0

## 0.7.0

### Patch Changes

- Updated dependencies [[`fdf0734`](https://github.com/iauti/platform/commit/fdf0734e75647952160ce785a512398e7ae35b2e)]:
  - @iauti/platform@0.7.0

## 0.6.0

### Minor Changes

- [`011bae5`](https://github.com/iauti/platform/commit/011bae56d77da1434d9a535c7011013557c830ae) Thanks [@gugell](https://github.com/gugell)! - `@iauti/platform-cloud` talks to IAUTI Platform Cloud on its own domain by default (`https://api.iautilabs.com/functions/v1/platform-api`); `host` still overrides it. React Native ships `<UpdatePrompt />`, the ready-made update UI (recommended: a dialog with Update and Later; required and block: a full-screen modal), in en, de, ro and ru like the native SDKs. Without a `storage` option it now falls back to `@react-native-async-storage/async-storage` (Expo Go) when react-native-mmkv is missing, and warns once in release builds too when only memory is left. Update opens the app's own store page when the manifest has no `storeUrl`: `market://` then the Play website on Android, `itms-apps://apps.apple.com/app/id<appStoreId>` on iOS (new `AppInfo.appStoreId`, read from `expoConfig.ios.appStoreUrl` in React Native). A tapped update reminder without a store link does the same: `openStoreFromNotification(payload)` opens the app's own store page, and `openUpdateFromNotification` takes a list of fallback links tried in order.

### Patch Changes

- Updated dependencies [[`011bae5`](https://github.com/iauti/platform/commit/011bae56d77da1434d9a535c7011013557c830ae)]:
  - @iauti/platform@0.6.0

## 0.5.0

### Patch Changes

- [#11](https://github.com/iauti/platform/pull/11) [`cc121d0`](https://github.com/iauti/platform/commit/cc121d05bcdd50b460e5ef23c7b2719b867a5155) Thanks [@gugell](https://github.com/gugell)! - Plugin contract shapes are built with named factories: `AttachmentFactory` (with `base64Bytes`), `SinkResultFactory`, `IdeaFactory` and `CapturedErrorFactory` in `@iauti/platform`, and `ReportUploadFactory` in `@iauti/platform-cloud`. The React Native, cloud, Supabase and Sentry plugins use them. No behaviour change.
- Updated dependencies [[`cc121d0`](https://github.com/iauti/platform/commit/cc121d05bcdd50b460e5ef23c7b2719b867a5155), [`cc121d0`](https://github.com/iauti/platform/commit/cc121d05bcdd50b460e5ef23c7b2719b867a5155), [`0807cfd`](https://github.com/iauti/platform/commit/0807cfdec985c40ee739da6e2cc055461293be65), [`cc121d0`](https://github.com/iauti/platform/commit/cc121d05bcdd50b460e5ef23c7b2719b867a5155)]:
  - @iauti/platform@0.5.0

## 0.4.0

### Patch Changes

- Updated dependencies [[`5aaac95`](https://github.com/iauti/platform/commit/5aaac95f02e7ed8dd7b1e189260c924ab12f4754)]:
  - @iauti/platform@0.4.0

## 0.3.4

No changes in this release.

## 0.3.3

No changes in this release.

## 0.3.2

No changes in this release.

## 0.3.1

No changes in this release.

## 0.3.0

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

- [`89cfdf8`](https://github.com/iauti/platform/commit/89cfdf8b18d366b66e4ca20f0f7b5786f132479c) Thanks [@gugell](https://github.com/gugell)! - Feedback reports carry the install source in `app.installSource`. The Cloud plugin sends only the
  attachments the API takes (up to 3 PNG/JPEG/WebP images of up to 5 MB), keeps a rate-limited
  report (429) queued and drops one the API refuses as too large (413/415). Numbered list items in
  `PlatformText` line up whatever the marker width.
- Updated dependencies [[`648d65e`](https://github.com/iauti/platform/commit/648d65ea19990ebc7ec48092a6604d13ad2c9503), [`89cfdf8`](https://github.com/iauti/platform/commit/89cfdf8b18d366b66e4ca20f0f7b5786f132479c)]:
  - @iauti/platform@0.1.0
