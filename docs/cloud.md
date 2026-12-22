# IAUTI Platform Cloud and `identify`

`@iauti/platform-cloud` connects the SDK to an IAUTI Platform server with one public key: the hosted
IAUTI Platform Cloud, or [your own copy](self-hosting.md). One plugin fills four ports:

| Port | Endpoint | What you get in the dashboard |
|---|---|---|
| `configSource` | `GET /v1/manifest` | Edit update rules and notices, publish, history |
| `feedbackSink` | `POST /v1/reports` | Inbox with screenshots, status, replies |
| `threadSource` | `GET/POST /v1/threads/:token` | The user sees your replies in the app |
| `presence` | `POST /v1/check-in` | Installs per version, who is behind, who you can reach |

```ts
import { createPlatform, updates, notices, feedback, review } from '@iauti/platform'
import { reactNativePlatform, storeReview } from '@iauti/platform-react-native'
import { platformCloud } from '@iauti/platform-cloud'

export const ops = createPlatform({ app: 'suitcase' })
  .use(reactNativePlatform())
  .use(platformCloud({ key: 'ipk_…' }))          // self-hosted: { key, host: 'https://…/functions/v1/platform-api' }
  .use(storeReview())
  .with(updates()).with(notices()).with(feedback()).with(review())
```

The key ships inside the app like a Sentry DSN. It can read that project's manifest and add
check-ins and reports; it cannot read anything back except the reply thread of a report the
device itself sent (by its random thread token).

Keep pieces elsewhere when you want: `platformCloud({ key, config: false })` and keep Firebase
Remote Config for the manifest, or `presence: false` to send no check-ins.

## Check-ins

After `start()` and `refresh()`, the SDK sends a check-in when something changed (app version,
build, OS, locale, the update outcome, the identity) or when the last one is older than 12 hours
(`createPlatform({ presenceIntervalMs })`). It is one small POST, fire-and-forget: failures are
retried on the next start or refresh and never surface to the user.

A check-in holds (spec §12):

- `installId`: a random UUID the SDK made on first launch. Not the IDFA/advertising id, not a
  device id; deleting the app makes a new one.
- `app`: platform, version, build, OS version, locale, region, install source
- `sessions`, `firstSeenAt`
- `update`: what the manifest says for this install right now (`recommended`, `required`, …) and the target version
- `identity`, only after you call `identify`

That is enough to answer "how many installs run 1.2 and are told to update" without any
analytics SDK.

## `identify`

```ts
// after sign-in
await ops.identify({ userId: user.id, traits: { plan: 'pro' } })

// when the push token arrives (expo-notifications, Firebase Messaging…)
await ops.identify({ pushToken })

// on sign-out: the install stays counted, anonymously
await ops.resetIdentity()
```

- `userId` and `pushToken` replace the previous value; `traits` merge.
- It is stored on the device and sent with every check-in, so the server always has the latest.
- Without a presence plugin, `identify` only stores (so you can add the cloud later).

With identities, the dashboard's Versions page can export the installs that are behind and have
a user id or push token, so you can tell them to update by push or email. Sending is yours to do
for now (your push provider / mail tool); the dashboard gives you the list.

**Privacy.** A user id, traits and push token are personal data once they point at a person.
Mention them in your privacy policy, keep traits short and non-sensitive, and call
`resetIdentity()` on sign-out. Report text is never part of a check-in.

## Swift and Kotlin

The native SDKs have the same client and the same check-in rules (spec §12, shared conformance
cases):

```swift
// Swift: product IautiPlatformCloud (CocoaPods: IautiPlatform/Cloud)
let ops = IautiPlatform(app: "suitcase").use(PlatformCloud(key: "ipk_…"))
await ops.start()
await ops.identify(userId: user.id, traits: ["plan": "pro"], pushToken: apnsToken)
```

```kotlin
// Kotlin: com.iautilabs.platform:cloud
val storage = SharedPreferencesStorage(context)
val platform = IautiPlatform.builder("suitcase", AndroidPlatform.info(context))
    .use(storage)
    .use(PlatformCloud(key = "ipk_…", storage = storage))
    .build()
platform.start()
platform.identify(userId = user.id, traits = mapOf("plan" to "pro"), pushToken = fcmToken)
```

Both keep the manifest's ETag on the device, send the install id next to each report, detect the
install source (StoreKit's `AppTransaction` environment on Apple platforms, the installer package
on Android) and come with a ready-made feedback form (`.platformFeedback(ops, isPresented:)` in
IautiPlatformUI, `FeedbackForm(platform)` in `com.iautilabs.platform:ui`). See [ios.md](ios.md)
and [android.md](android.md).

## HTTP API

All requests carry `x-platform-key: ipk_…` (older SDKs send `x-appops-key`, and keys made
before the rename start with `aop_`; both still work). JSON in, JSON out.

| Method | Path | Body | Response |
|---|---|---|---|
| GET | `/v1/manifest` | | manifest, `ETag`, `Cache-Control: private, max-age=5, must-revalidate`; `If-None-Match` → 304 |
| POST | `/v1/check-in` | `PresenceSnapshot` | 204 |
| POST | `/v1/reports` | `{ report, installId? }` (spec §11; `installId` links it to the install’s check-ins; base64 attachments up to 3 × 5 MB, png/jpeg/webp) | 201 `{ threadToken }`; same id again is a no-op. On the Free plan screenshots are not stored: 201 `{ threadToken, attachmentsDropped: n }` |
| GET | `/v1/threads/:token` | | `[{ id, from: 'user'|'team', body, at }]` |
| POST | `/v1/threads/:token` | `{ body }` | 204 |

A published change reaches an app on its next start or `refresh()` (call it when the app comes
to the foreground) within about 5 seconds: HTTP caches may reuse the manifest that long, then
revalidate it with the ETag. A manifest slower than the 1.5 s start budget is applied when it
arrives.

Plans (IAUTI Platform Cloud): the API never refuses data for being over a plan. Free drops
feedback screenshots (above) and the monthly-install limit is soft (the dashboard warns).
See [architecture](architecture.md#what-is-enforced-where).

Errors: 400 invalid payload, 401 unknown key, 404 unknown thread, 413 too large, 415 attachment
not a PNG/JPEG/WebP image, 429 rate limited (`Retry-After` in seconds), 5xx retry later. The SDKs
keep a report queued on 429 and 5xx and drop it on other 4xx.

Limits (fixed hourly windows, counted per project key, per install or thread, and per client IP,
which is only stored as a salted hash):

| Route | Per key | Per install / thread | Per IP | Sizes |
|---|---|---|---|---|
| `POST /v1/reports` | 500 | 10 per install | 30 | message ≤ 8000 chars, ≤ 3 attachments of ≤ 5 MB, context ≤ 16 KB |
| `POST /v1/threads/:token` | 1000 | 30 per thread | 60 | body ≤ 8000 chars |
| `POST /v1/check-in` (also identify) | 30 000 | 60 per install | 600 | traits ≤ 4 KB, body ≤ 64 KB |
