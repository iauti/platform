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
| `linkEvents` | `true` | Adds `sentry.event` (`Sentry.lastEventId()`) to the report context. The user sees it in the preview; you can open the crash from the report. |
| `promptOnError` | `false` | Adds a Sentry event processor (`Sentry.addEventProcessor`, feature-detected) that, for each error or fatal event, calls `feedback.reportError` with the event's `event_id` and exception type. A feedback prompt is raised only when the manifest sets `feedback.onError` (at most one per 5 minutes); the report sent next carries that event as `sentry.event`, ahead of `lastEventId()`. The event itself is never changed or dropped; transactions and feedback events are ignored. |
| `mirrorFeedback` | `false` | Also sends every report to Sentry User Feedback (`captureFeedback`) with attachments and `associatedEventId`. Add it after your main sink to keep that one primary. |

Asking for feedback after a crash, with the report linked to it:

```ts
ops.use(sentry(Sentry, { promptOnError: true })).with(feedback());
// manifest: { "feedback": { "onError": true } }; React Native: useFeedbackTrigger(open)
```

Using only Sentry for feedback:

```ts
ops.use(sentry(Sentry, { mirrorFeedback: true })).with(feedback());
// the Sentry sink is the only sink, so it is the primary
```

Native: `IautiPlatformSentry` (Swift) and `com.iautilabs.platform:sentry` (Kotlin) take closures instead of the SDK
object, for the same reason — see [iOS](../ios.md#sentry) and [Android](../android.md#sentry).
`promptOnError` there is a `SentryErrors` object: call its `forward(eventId:exceptionType:isError:)`
from Sentry's `beforeSend` and return the event unchanged; the rules above apply as they are.

Server-side Sentry (release health per version, a suggested kill switch when crash-free sessions
drop) belongs to the IAUTI Platform dashboard and is not part of the SDK.
