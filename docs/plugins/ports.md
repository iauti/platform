# Ports reference

Types are from `@iauti/platform` (`src/plugin.ts`). Swift and Kotlin use the same names.

| Port (`provides.…`) | One or many | Used by | Built-in providers |
|---|---|---|---|
| `platform` | one | everything | `reactNativePlatform()`, `memoryPlatform()` |
| `configSource` | one | all modules | `staticConfig`, `bundledConfig`, `supabase`, `firebaseRemoteConfig` |
| `storeVersion` | one | `updates` | `itunesLookup`, `playUpdates()` |
| `feedbackSink` | many (first = primary) | `feedback` | `webhookSink`, `mailSink`, `memorySink`, `supabase`, `firestoreSink`, `sentry` (mirror) |
| `attachmentStore` | one | `feedback` | `supabase`, `firebaseStorageAttachments` |
| `threadSource` | one | `feedback` replies | `supabase` |
| `boardSource` | one | `board` | `supabase` |
| `reviewPresenter` | one | `review` | `storeReview()` |

"One" ports: the **last** plugin passed to `use()` that provides it wins.

## `platform: PlatformPort`

```ts
info(): AppInfo-without-app        // platform, version, build, osVersion, locale, region, installSource, bundleId, appStoreId
storage: KeyValueStorage           // get / set / remove strings; sync or async
randomId?(): string                // default: crypto.getRandomValues UUID v4
openUrl?(url): Promise<void>
captureScreen?(): Promise<Attachment | null>
onShake?(listener): () => void
```

## `configSource: ConfigSource`

```ts
load(info: AppInfo): Promise<unknown>  // JSON text or object; null = no manifest; throw = keep cache
```

## `storeVersion: StoreVersionSource`

```ts
latestVersion(info): Promise<string | null>  // the version the store serves; null = unknown
```

## `feedbackSink: FeedbackSink`

```ts
name: string
acceptsAttachments?: boolean                   // default true; false → attachments removed
submit(report: FeedbackReport): Promise<{ threadToken?: string } | void>
// throw retryable(e) → stays queued;  throw e → final
```

## `attachmentStore: AttachmentStore`

```ts
upload(attachment, { id, app }): Promise<{ url: string }>  // runs before any sink; sinks get url, data: null
```

## `threadSource: ThreadSource`

```ts
messages(threadToken): Promise<{ id, from: 'user' | 'team', body, at }[]>
reply(threadToken, body): Promise<void>
```

## `boardSource: BoardSource`

```ts
list(voterId): Promise<Idea[]>          // voterId = SHA-256 of the install id
vote(ideaId, voterId) / unvote(ideaId, voterId): Promise<void>
propose?({ title, body }, voterId): Promise<Idea>
```

## `reviewPresenter: ReviewPresenter`

```ts
isAvailable(): Promise<boolean>
request(): Promise<void>
```

## `presence: PresenceSink`

```ts
report(snapshot: PresenceSnapshot): Promise<void>   // throw to have it retried on the next start/refresh
```

Receives install check-ins: install id, app version/build/OS, sessions, the current update
outcome and the identity from `ops.identify()`. Sent after `start()`/`refresh()` when something
changed or the last one is older than `presenceIntervalMs` (12 h). See [cloud.md](../cloud.md).
Write one to send check-ins to your own backend or analytics.

## `errorSource: ErrorSource`

```ts
onError(listener: (e: { errorName?: string; eventId?: string }) => void): () => void
```

Errors another tool captured, so `feedback()` can offer a report after one (manifest
`feedback.onError`). `feedback()` subscribes on start while `onError` is on and calls
`feedback.reportError` for each. Pass the error's type and the tracker's event id only, never the
message or stack, and never change or drop the tool's own events. `sentry(Sentry, { promptOnError:
sentryErrors() })` provides one fed from `beforeSend` (or `promptOnError: true`, an event processor).

## Facts, context, hooks

```ts
facts?: () => Facts | Promise<Facts>                         // 300 ms budget
context?: () => Record<string, string> | Promise<…>          // added to report.context, visible in preview
hooks?: {
  onStart({ info }), onConfig({ manifest, source }), onUpdateOutcome(result), onNotice({ id, style }),
  onFeedbackPrompt({ trigger, errorName, eventId, source }),
  onReportQueued({ id, kind }), onReportSent({ id, sink, primary }),
  onReportFailed({ id, sink, willRetry, error }), onReviewMoment({ moment, shown, reason }),
  onError({ plugin, where, error }),
}
```

## Modules

You can write modules too (`Module<'key', Api>` with `create(runtime)` and optional `start`), but
prefer a plugin: modules are features the docs and the dashboard know about; plugins are where
they run.
