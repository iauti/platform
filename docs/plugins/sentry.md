# Sentry

For apps that already use Sentry. `@iauti/platform-sentry` has no dependency on `@sentry/*`: you
pass your `Sentry` object, so it works with `@sentry/react-native`, `@sentry/browser` and any
version that has `setTag`.

```ts
import * as Sentry from '@sentry/react-native';
import { sentry } from '@iauti/platform-sentry';

ops.use(sentry(Sentry, { tagRules: true, linkEvents: true, mirrorFeedback: false }));
```

| Option | Default | What it does |
|---|---|---|
| `tagRules` | `true` | Sets `platform.rule`, `platform.outcome`, `platform.manifest` tags, so every crash shows which rule and manifest the device saw. Filter Sentry issues by `platform.rule:nudge-half` to compare a rollout. |
| `linkEvents` | `true` | Adds `sentry.event` (`Sentry.lastEventId()`) to the report context. The user sees it in the preview; you can open the crash from the report. |
| `mirrorFeedback` | `false` | Also sends every report to Sentry User Feedback (`captureFeedback`) with attachments and `associatedEventId`. Add it after your main sink to keep that one primary. |

Using only Sentry for feedback:

```ts
ops.use(sentry(Sentry, { mirrorFeedback: true })).with(feedback());
// the Sentry sink is the only sink, so it is the primary
```

Native: `IautiPlatformSentry` (Swift) and `com.iautilabs.platform:sentry` (Kotlin) take closures instead of the SDK
object, for the same reason — see [iOS](../ios.md#sentry) and [Android](../android.md#sentry).

Server-side Sentry (release health per version, a suggested kill switch when crash-free sessions
drop) belongs to the IAUTI Platform dashboard and is not part of the SDK.
