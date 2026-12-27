---
'@iauti/platform-sentry': patch
---

`sentry(Sentry, …)` typechecks again with the real `@sentry/react-native` / `@sentry/browser` object: `addEventProcessor` (new in 0.3.0) now accepts any Sentry SDK's processor type. A type test against `@sentry/core` keeps it that way.
