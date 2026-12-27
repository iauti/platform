# Sentry

For apps that already use Sentry. `@iauti/platform-sentry` has no dependency on `@sentry/*`: you
pass your `Sentry` object, so it works with `@sentry/react-native`, `@sentry/browser` and any
version that has `setTag`.

```ts
import * as Sentry from '@sentry/react-native';
import { sentry } from '@iauti/platform-sentry';

ops.use(sentry(Sentry, { tagRules: true, linkEvents: true, mirrorFeedback: false, promptOnError: false }));
```

| Option | Default | What it does |
|---|---|---|
| `tagRules` | `true` | Sets `platform.rule`, `platform.outcome`, `platform.manifest` tags, so every crash shows which rule and manifest the device saw. Filter Sentry issues by `platform.rule:nudge-half` to compare a rollout. |
| `linkEvents` | `true` | Adds `sentry.event` to the report context: the last error your `beforeSend` forwarded when `promptOnError` is a `sentryErrors()` forwarder, otherwise `Sentry.lastEventId()` (which may name an event `beforeSend` or sampling dropped). The user sees it in the preview; you can open the crash from the report. |
| `promptOnError` | `false` | A `sentryErrors()` forwarder (recommended) or `true`. For each error or fatal event it calls `feedback.reportError` with the event's `event_id` and exception type. A feedback prompt is raised only when the manifest sets `feedback.onError` (at most one per 5 minutes); the report sent next carries that event as `sentry.event`, ahead of the last event id. With the forwarder, only events your `beforeSend` returns are seen. With `true`, a Sentry event processor (`Sentry.addEventProcessor`, feature-detected) sees every captured error, **before** `beforeSend` and sampling, so it cannot tell which ones Sentry will drop. Events are never changed or dropped; transactions and feedback events are ignored. |
| `mirrorFeedback` | `false` | Also sends every report to Sentry User Feedback (`captureFeedback`) with attachments and `associatedEventId`. Add it after your main sink to keep that one primary. |

Asking for feedback after a crash, with the report linked to it. Forward from your own
`beforeSend` the event you are about to return, so a report never points at an event Sentry never
received:

```ts
import * as Sentry from '@sentry/react-native';
import { sentry, sentryErrors } from '@iauti/platform-sentry';

const errors = sentryErrors();
Sentry.init({
  dsn: '…',
  beforeSend: (event) => {
    const out = scrub(event); // your filter: null drops the event
    if (out) errors.forward(out); // reads only the exception type and event id
    return out;
  },
});

ops.use(sentry(Sentry, { promptOnError: errors })).with(feedback());
// manifest: { "feedback": { "onError": true } }; React Native: useFeedbackTrigger(open)
```

Which one:

- **`promptOnError: errors`** (a `sentryErrors()` forwarder) whenever `beforeSend` filters or
  returns null for some events (only unhandled crashes, scrubbing, ignore lists) or `sampleRate`
  is below 1. Only forwarded events prompt, and `linkEvents` links the last forwarded error
  instead of `Sentry.lastEventId()`; with nothing forwarded yet, the report carries no
  `sentry.event`. Call `forward` last, after your own checks, and only for a non-null return.
- **`promptOnError: true`** only when Sentry sends every error it captures (no `beforeSend`
  filter, `sampleRate` 1). It needs no `beforeSend`, but its event processor runs before
  `beforeSend` and sampling: an event dropped there still raises the prompt, and the report says
  it is linked to a crash report that does not exist.

Using only Sentry for feedback:

```ts
ops.use(sentry(Sentry, { mirrorFeedback: true })).with(feedback());
// the Sentry sink is the only sink, so it is the primary
```

Native: `IautiPlatformSentry` (Swift) and `com.iautilabs.platform:sentry` (Kotlin) take closures instead of the SDK
object, for the same reason — see [iOS](../ios.md#sentry) and [Android](../android.md#sentry).
`promptOnError` there is a `SentryErrors` object, like `sentryErrors()` here: call its
`forward(eventId:exceptionType:isError:)` from Sentry's `beforeSend` and return the event
unchanged; the rules above apply as they are.

Server-side Sentry (release health per version, a suggested kill switch when crash-free sessions
drop) belongs to the IAUTI Platform dashboard and is not part of the SDK.
