# IAUTI Platform for Android

The Kotlin SDK. It reads your manifest on launch and decides on the device:
update outcome, notices, feedback form, review prompt. It follows [the spec](../spec/README.md)
and passes every case in `spec/conformance`.

Four artifacts, group `com.iautilabs.platform`, version `0.1.0`:

| Artifact | What it is |
|---|---|
| `com.iautilabs.platform:core` | Pure Kotlin/JVM. Rules, plugin API, runtime, built-in plugins. |
| `com.iautilabs.platform:android` | App info from `PackageManager`, `SharedPreferencesStorage`, Play Store links. |
| `com.iautilabs.platform:review` | Google Play in-app review. The only module that pulls Play libraries. |
| `com.iautilabs.platform:sentry` | Sentry glue. No dependency on `io.sentry`; you pass three calls in. |
| `com.iautilabs.platform:ui` | Optional Compose UI: update prompt, notices, formatted text. Pulls Compose Material 3. |

`core` needs only `kotlinx-coroutines-core` and `kotlinx-serialization-json`. `android` adds no
Google Play Services. Min SDK 24.

## Install

The artifacts are **not published yet**. Use a composite build or `mavenLocal` for now.

Composite build, in your app's `settings.gradle.kts`:

```kotlin
includeBuild("../platform/sdks/android")
```

Or publish locally once (`cd sdks/android && ./gradlew publishToMavenLocal`) and add `mavenLocal()`
to your repositories.

Then:

```kotlin
dependencies {
    implementation("com.iautilabs.platform:core:0.1.0")
    implementation("com.iautilabs.platform:android:0.1.0")
    implementation("com.iautilabs.platform:review:0.1.0")  // optional: Play in-app review
    implementation("com.iautilabs.platform:sentry:0.1.0")  // optional: Sentry tags and feedback mirror
    implementation("com.iautilabs.platform:ui:0.1.0")      // optional: ready-made Compose prompts
}
```

### Ready-made UI (`com.iautilabs.platform:ui`)

Optional. Skip it if you draw your own prompts: `ops.updates.state` and `ops.notices.state` give
you everything, including `format` (spec §10) and `parseText` for formatted bodies.

```kotlin
setContent {
    AppTheme {
        PlatformNotices(ops) { AppContent() }          // banners above, sheet notices as dialogs
        PlatformUpdatePrompt(ops, strings = myStrings) // UpdatePromptStrings: your translations
    }
}
```

- Plain text that can be dismissed uses a Material `AlertDialog`.
- Formatted text (`format: "markdown"`) uses a bottom sheet with native rendering: bold, italic,
  links and lists through `AnnotatedString`, no third-party Markdown library. `PlatformText(body,
  format)` is the same composable for your own screens.
- `required` and `block`, and notices that are not dismissible, show as full-screen dialogs that
  cannot be dismissed.

## Quick start

Build one `IautiPlatform` in `Application.onCreate` and start it. `start()` never throws. It shows the
cached manifest first, then fetches with a 1.5 s timeout. If the fetch fails, the cache stays.

```kotlin
class App : Application() {
    lateinit var platform: IautiPlatform

    override fun onCreate() {
        super.onCreate()
        platform = IautiPlatform.builder(app = "suitcase", info = AndroidPlatform.info(this))
            .use(StaticConfig("https://cdn.example.com/suitcase.json"))
            .use(SharedPreferencesStorage(this))
            .use(WebhookSink("https://example.com/feedback", headers = mapOf("Authorization" to "Bearer …")))
            .use(playReviewPlugin { currentActivity })   // from com.iautilabs.platform:review
            .facts { factsOf("plan" to billing.plan()) }  // optional, 300 ms budget
            .build()

        ProcessLifecycleOwner.get().lifecycleScope.launch { platform.start() }
    }
}
```

`currentActivity` is yours to track (an `ActivityLifecycleCallbacks` that keeps the resumed one).
Call `platform.updates.check()` on resume if you want a fresh outcome during long sessions.

### Compose: block, nudge, notices

`updates.state` is a `StateFlow<UpdateResult>`. `required` and `block` get a full screen.
`recommended` gets a banner the user can dismiss.

```kotlin
@Composable
fun AppRoot(platform: IautiPlatform, content: @Composable () -> Unit) {
    val update by platform.updates.state.collectAsState()
    val notices by platform.notices.state.collectAsState()
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val locale = Locale.getDefault().toLanguageTag()

    when (update.outcome) {
        Outcome.REQUIRED, Outcome.BLOCK -> {
            val text = pickText(update.message, locale)
            Column(Modifier.fillMaxSize().padding(24.dp), verticalArrangement = Arrangement.Center) {
                Text(text?.title ?: "Please update", style = MaterialTheme.typography.headlineSmall)
                text?.body?.let { Text(it) }
                Button(onClick = { PlayStoreUrl.open(context, update.storeUrl) }) {
                    Text(text?.action ?: "Update")
                }
            }
            return
        }
        else -> Unit
    }

    Column {
        if (update.outcome == Outcome.RECOMMENDED) {
            val text = pickText(update.message, locale)
            Row(Modifier.fillMaxWidth().padding(12.dp)) {
                Text(text?.title ?: "Update available", Modifier.weight(1f))
                TextButton(onClick = { PlayStoreUrl.open(context, update.storeUrl) }) { Text("Update") }
                TextButton(onClick = { scope.launch { platform.updates.dismiss() } }) { Text("Later") }
            }
        }
        for (notice in notices) {
            val text = pickText(notice.text, locale)
            Row(Modifier.fillMaxWidth().padding(12.dp)) {
                Text(text?.title.orEmpty(), Modifier.weight(1f))
                if (notice.dismissible) {
                    TextButton(onClick = { scope.launch { platform.notices.dismiss(notice.id) } }) { Text("OK") }
                }
            }
        }
        content()
    }
}
```

A dismissed recommended update reads `none` with reason `dismissed` until its rule, target or
text changes (spec §6.1; the 20 most recent dismissals are kept). Show a one-time prompt once per
`updates.promptKey`, and only after `updates.settled` (this launch's config load finished), so it
never shows the cached manifest's text when a fresher one is on the way. Dismissed notices stay
dismissed.

### Compose: feedback form

Show the user the report before sending. `preview(draft)` returns exactly what `submit(report)`
sends: message, email, context, app info, the update rule.

```kotlin
@Composable
fun FeedbackForm(platform: IautiPlatform, onDone: () -> Unit) {
    val config by platform.feedback.config.collectAsState()
    if (!config.enabled) return
    var message by remember { mutableStateOf("") }
    var email by remember { mutableStateOf("") }
    var preview by remember { mutableStateOf<FeedbackReport?>(null) }
    var error by remember { mutableStateOf<FeedbackError?>(null) }
    val scope = rememberCoroutineScope()

    Column(Modifier.padding(16.dp)) {
        OutlinedTextField(message, { message = it }, label = { Text("What happened?") })
        if (config.email != "hidden") {
            OutlinedTextField(email, { email = it }, label = { Text("Email (${config.email})") })
        }
        Button(onClick = {
            scope.launch { preview = platform.feedback.preview(FeedbackDraft(message, email = email.ifBlank { null })) }
        }) { Text("Review") }

        preview?.let { report ->
            Text("We will send:")
            report.context.forEach { (k, v) -> Text("$k: $v") }
            Text("App ${report.app.version} (${report.app.build}), Android ${report.app.osVersion}")
            Button(onClick = {
                scope.launch {
                    when (val result = platform.feedback.submit(report)) {
                        is SubmitResult.Queued -> onDone()       // sent now or queued offline
                        is SubmitResult.Invalid -> error = result.error
                    }
                }
            }) { Text("Send") }
        }
        error?.let { Text("Cannot send: ${it.wire}") }  // empty, too_long, invalid_email, email_required
    }
}
```

Set context the app knows with `platform.feedback.setContext("screen", "export")`.
Reports that cannot be sent wait in a queue on disk. Each sink retries on its own with backoff
(30 s doubling, capped at 1 h, 8 tries). `platform.feedback.pending` counts reports the primary sink
has not taken. `platform.feedback.flush()` retries now.

### Review moment

Call it when the user finished something, never after asking how they feel.

```kotlin
scope.launch {
    val (shown, reason) = platform.review.moment("export_done")
}
```

The manifest decides (sessions, days since install, cooldown, yearly cap). The SDK also holds the
prompt while a `required` or `block` update is pending (reason `update_pending`). Google decides
whether the sheet really appears.

## Built-in plugins

| Plugin | Port | Notes |
|---|---|---|
| `StaticConfig(url, headers)` | `ConfigSource` | `HttpURLConnection`. Sends `If-None-Match`; a 304 keeps the cache. Sends nothing about the user. |
| `BundledConfig(json)` | `ConfigSource` | A manifest in the app. For tests, previews, or offline-only apps. |
| `WebhookSink(url, headers)` | `FeedbackSink` | POSTs the spec §11 JSON. `Idempotency-Key` = report id. 408/429/5xx/network retry; other 4xx are permanent. |
| `MemoryStorage()` | `KeyValueStorage` | The default. Nothing survives a restart. |
| `SharedPreferencesStorage(context)` | `KeyValueStorage` | `com.iautilabs.platform:android`. Private file `iauti-platform`. |
| `PlayReviewPresenter { activity }` / `playReviewPlugin { activity }` | `ReviewPresenter` | `com.iautilabs.platform:review`. Play In-App Review. |
| `sentryPlugin(...)` | hooks, context, sink | `com.iautilabs.platform:sentry`. See below. |

`AndroidPlatform.info(context)` fills `AppInfo`: `versionName`, `versionCode`, `Build.VERSION.RELEASE`,
locale and region, and the install source (`dev` for debuggable builds, `play` when
`com.android.vending` installed it, `sideload` otherwise).

`PlayStoreUrl.web(packageName)` gives the `storeUrl` for your manifest.
`PlayStoreUrl.open(context, url)` opens the Play app, or the browser.

## Plugins

A plugin is a `Plugin` with a name, an `apiVersion` (now `1`) and any of these:

| Field | Port | When several plugins set it |
|---|---|---|
| `configSource` | `ConfigSource` | last `use()` wins |
| `storeVersionSource` | `StoreVersionSource` | last wins |
| `reviewPresenter` | `ReviewPresenter` | last wins |
| `storage` | `KeyValueStorage` | last wins |
| `feedbackSinks` | `FeedbackSink` | all kept; the first is the primary |
| `facts` | `suspend () -> Facts` | all run, merged in order |
| `reportContext` | `suspend () -> Map<String, String>` | all run, merged in order |
| `hooks` | `Hooks` | all called |

The builder refuses a plugin whose `apiVersion` is higher than the SDK's.
A report counts as sent when the primary sink takes it. Other sinks are mirrors: they get the
report too, best effort. A sink with `acceptsAttachments = false` gets the report without files.

Hooks get ids and outcomes, never report text or emails:
`onConfig`, `onUpdateOutcome`, `onReportQueued`, `onReportSent`, `onReportFailed`,
`onReviewMoment`, `onError`.

### A config source

Return the manifest JSON, or `null` to keep the cached one. Throwing also keeps the cache.

```kotlin
class FirebaseConfig(private val remoteConfig: FirebaseRemoteConfig) : ConfigSource {
    override suspend fun load(info: AppInfo): String? {
        remoteConfig.fetchAndActivate().await()
        return remoteConfig.getString("platform_manifest").ifBlank { null }
    }
}

IautiPlatform.builder("suitcase", info).use(FirebaseConfig(Firebase.remoteConfig))
```

### A feedback sink

Treat `report.id` as an idempotency key: the queue may deliver a report twice.
Throw `RetryableException` when trying later may work. Any other exception is permanent.

```kotlin
class SupabaseSink(private val client: SupabaseClient) : FeedbackSink {
    override val name = "supabase"
    override val acceptsAttachments = false

    override suspend fun submit(report: FeedbackReport): SinkResult {
        try {
            client.from("feedback").upsert(Json.parseToJsonElement(report.toJson())) { onConflict = "id" }
        } catch (e: IOException) {
            throw RetryableException("offline", e)
        }
        return SinkResult(reference = report.id)
    }
}

IautiPlatform.builder("suitcase", info)
    .use(Plugin(name = "supabase", apiVersion = 1, feedbackSinks = listOf(SupabaseSink(client))))
```

## Sentry

`com.iautilabs.platform:sentry` has no Sentry dependency. Pass the calls from your own `io.sentry` setup:

```kotlin
import io.sentry.Sentry
import io.sentry.protocol.Feedback
import io.sentry.protocol.SentryId

val sentry = sentryPlugin(
    setTag = { key, value -> Sentry.setTag(key, value) },
    lastEventId = { Sentry.getLastEventId().takeIf { it != SentryId.EMPTY_ID }?.toString() },
    // Optional: mirror every report into Sentry User Feedback (Sentry Java 8.x).
    captureFeedback = { message, email, context ->
        val feedback = Feedback(message).apply {
            contactEmail = email
            context["sentry.event"]?.let { associatedEventId = SentryId(it) }
        }
        Sentry.captureFeedback(feedback)
    },
)

IautiPlatform.builder("suitcase", info).use(sentry)
```

It does three things:

- tags `platform.rule`, `platform.outcome` and `platform.manifest` on every update outcome, so a crash
  shows which rule the user was under;
- adds `sentry.event` (the last event id) to each report's context; the user sees it in the preview;
- with `captureFeedback`, mirrors reports into Sentry as a non-primary sink, without attachments.

Put your own sink first if you want it to be the primary.

## Privacy

- Reading the manifest sends nothing about the user. `StaticConfig` sends a plain GET.
- The install id is a random UUID kept on the device. Rules see only its SHA-256
  (`installAllowlist`); rollouts hash it locally. `platform.installHash()` shows the hash, so a
  tester can send it to you for an allowlist.
- Nothing is sent without a user tap. A report holds what the user typed and what `preview()`
  showed them. Context providers must not add anything the user should not see.
- Hooks never receive report text or emails.
- With `feedback.email = "hidden"` the SDK drops any email from the report.
- Storage is the app's private SharedPreferences. The queue keeps reports (and attachments) there
  until a sink takes them.
