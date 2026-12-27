# @iauti/platform-cloud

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
