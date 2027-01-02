---
"@iauti/platform": minor
"@iauti/platform-react-native": minor
---

React Native hooks: one shake calls `useShakeToReport` once even with an inline callback, hooks that need a missing module say which `.with()` to add, and `useThreads()` keeps the same empty array without the feedback module. Declare your client once in `Register` and `usePlatform()` is typed without a type argument (`usePlatform<T>()` is deprecated). New `useUpdatesModule()`, `useNoticesModule()` and `useFeedbackModule()`, and named types for what the hooks return. `PlatformErrorBoundary` passes an error thrown by its `onError` to the client's `onError`.

**Breaking:** `useNotices()` returns `getText(notice)` instead of `text(notice)`, so it no longer clashes with `useUpdate().text`, which is a value.
