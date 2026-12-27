---
'@iauti/platform': minor
'@iauti/platform-react-native': minor
'@iauti/platform-sentry': minor
---

Feedback after an error. The manifest setting `feedback.onError` (default `false`) lets
`feedback.reportError(error, { eventId, source })` raise a prompt on the new `feedback.prompt$`
(at most one per 5 minutes, `feedback({ errorCooldownMs })`); `dismissPrompt()` clears it. Only the
error's type and the event id are kept, never the message or stack; a report sent while the prompt
is up carries `trigger`, `error.name` and `sentry.event` in its (previewed) context. Shakes feed the
same `prompt$`, `onShake` is unchanged. New `errorSource` port and `onFeedbackPrompt` hook.

React Native: `useFeedbackTrigger(open)`, `useFeedbackPrompt()` and `PlatformErrorBoundary`.
Sentry: `sentry(Sentry, { promptOnError: true })` reports every captured error event through an
event processor, without changing it, and the report links to that event. Swift and Kotlin parse
`feedback.onError` into their feedback config; prompting there is not implemented yet.
