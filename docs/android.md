# AppOps for Android

The Kotlin SDK. It reads your manifest on launch and decides on the device:
update outcome, notices, feedback form, review prompt. It follows [the spec](../spec/README.md)
and passes every case in `spec/conformance`.

Four artifacts, group `dev.appops`, version `0.1.0`:

| Artifact | What it is |
|---|---|
| `dev.appops:core` | Pure Kotlin/JVM. Rules, plugin API, runtime, built-in plugins. |
| `dev.appops:android` | App info from `PackageManager`, `SharedPreferencesStorage`, Play Store links. |
| `dev.appops:review` | Google Play in-app review. The only module that pulls Play libraries. |
| `dev.appops:sentry` | Sentry glue. No dependency on `io.sentry`; you pass three calls in. |
| `dev.appops:ui` | Optional Compose UI: update prompt, notices, formatted text. Pulls Compose Material 3. |

`core` needs only `kotlinx-coroutines-core` and `kotlinx-serialization-json`. `android` adds no
Google Play Services. Min SDK 24.

## Install

The artifacts are **not published yet**. Use a composite build or `mavenLocal` for now.

Composite build, in your app's `settings.gradle.kts`:

```kotlin
includeBuild("../appops/sdks/android")
```

Or publish locally once (`cd sdks/android && ./gradlew publishToMavenLocal`) and add `mavenLocal()`
to your repositories.

Then:

```kotlin
dependencies {
    implementation("dev.appops:core:0.1.0")
    implementation("dev.appops:android:0.1.0")
    implementation("dev.appops:review:0.1.0")  // optional: Play in-app review
    implementation("dev.appops:sentry:0.1.0")  // optional: Sentry tags and feedback mirror
    implementation("dev.appops:ui:0.1.0")      // optional: ready-made Compose prompts
}
```

### Ready-made UI (`dev.appops:ui`)

Optional. Skip it if you draw your own prompts: `ops.updates.state` and `ops.notices.state` give
you everything, including `format` (spec §10) and `parseText` for formatted bodies.

```kotlin
setContent {
    AppTheme {
        AppOpsNotices(ops) { AppContent() }          // banners above, sheet notices as dialogs
        AppOpsUpdatePrompt(ops, strings = myStrings) // UpdatePromptStrings: your translations
    }
}
```

- Plain text that can be dismissed uses a Material `AlertDialog`.
- Formatted text (`format: "markdown"`) uses a bottom sheet with native rendering: bold, italic,
  links and lists through `AnnotatedString`, no third-party Markdown library. `AppOpsText(body,
  format)` is the same composable for your own screens.
- `required` and `block`, and notices that are not dismissible, show as full-screen dialogs that
  cannot be dismissed.

## Quick start

Build one `AppOps` in `Application.onCreate` and start it. `start()` never throws. It shows the
cached manifest first, then fetches with a 1.5 s timeout. If the fetch fails, the cache stays.

```kotlin
class App : Application() {
    lateinit var appOps: AppOps

    override fun onCreate() {
        super.onCreate()
        appOps = AppOps.builder(app = "suitcase", info = AndroidPlatform.info(this))
            .use(StaticConfig("https://cdn.example.com/suitcase.json"))
            .use(SharedPreferencesStorage(this))
            .use(WebhookSink("https://example.com/feedback", headers = mapOf("Authorization" to "Bearer …")))
            .use(playReviewPlugin { currentActivity })   // from dev.appops:review
            .facts { factsOf("plan" to billing.plan()) }  // optional, 300 ms budget
            .build()

        ProcessLifecycleOwner.get().lifecycleScope.launch { appOps.start() }
    }
}
```

`currentActivity` is yours to track (an `ActivityLifecycleCallbacks` that keeps the resumed one).
Call `appOps.updates.check()` on resume if you want a fresh outcome during long sessions.

### Compose: block, nudge, notices

`updates.state` is a `StateFlow<UpdateResult>`. `required` and `block` get a full screen.
`recommended` gets a banner the user can dismiss.

```kotlin
@Composable
fun AppRoot(appOps: AppOps, content: @Composable () -> Unit) {
    val update by appOps.updates.state.collectAsState()
    val notices by appOps.notices.state.collectAsState()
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
                TextButton(onClick = { scope.launch { appOps.updates.dismiss() } }) { Text("Later") }
            }
        }
        for (notice in notices) {
            val text = pickText(notice.text, locale)
            Row(Modifier.fillMaxWidth().padding(12.dp)) {
                Text(text?.title.orEmpty(), Modifier.weight(1f))
                if (notice.dismissible) {
                    TextButton(onClick = { scope.launch { appOps.notices.dismiss(notice.id) } }) { Text("OK") }
                }
            }
        }
        content()
    }
}
```

A dismissed recommended update reads `none` with reason `dismissed` until the manifest
recommends a different target. Dismissed notices stay dismissed.

### Compose: feedback form

Show the user the report before sending. `preview(draft)` returns exactly what `submit(report)`
sends: message, email, context, app info, the update rule.

```kotlin
@Composable
fun FeedbackForm(appOps: AppOps, onDone: () -> Unit) {
    val config by appOps.feedback.config.collectAsState()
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
            scope.launch { preview = appOps.feedback.preview(FeedbackDraft(message, email = email.ifBlank { null })) }
        }) { Text("Review") }

        preview?.let { report ->
            Text("We will send:")
            report.context.forEach { (k, v) -> Text("$k: $v") }
            Text("App ${report.app.version} (${report.app.build}), Android ${report.app.osVersion}")
            Button(onClick = {
                scope.launch {
                    when (val result = appOps.feedback.submit(report)) {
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

Set context the app knows with `appOps.feedback.setContext("screen", "export")`.
Reports that cannot be sent wait in a queue on disk. Each sink retries on its own with backoff
(30 s doubling, capped at 1 h, 8 tries). `appOps.feedback.pending` counts reports the primary sink
has not taken. `appOps.feedback.flush()` retries now.

### Review moment

Call it when the user finished something, never after asking how they feel.

```kotlin
scope.launch {
    val (shown, reason) = appOps.review.moment("export_done")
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
| `SharedPreferencesStorage(context)` | `KeyValueStorage` | `dev.appops:android`. Private file `appops`. |
| `PlayReviewPresenter { activity }` / `playReviewPlugin { activity }` | `ReviewPresenter` | `dev.appops:review`. Play In-App Review. |
| `sentryPlugin(...)` | hooks, context, sink | `dev.appops:sentry`. See below. |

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
        return remoteConfig.getString("appops_manifest").ifBlank { null }
    }
}

AppOps.builder("suitcase", info).use(FirebaseConfig(Firebase.remoteConfig))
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

AppOps.builder("suitcase", info)
    .use(Plugin(name = "supabase", apiVersion = 1, feedbackSinks = listOf(SupabaseSink(client))))
```

## Sentry

`dev.appops:sentry` has no Sentry dependency. Pass the calls from your own `io.sentry` setup:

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

AppOps.builder("suitcase", info).use(sentry)
```

It does three things:

- tags `appops.rule`, `appops.outcome` and `appops.manifest` on every update outcome, so a crash
  shows which rule the user was under;
- adds `sentry.event` (the last event id) to each report's context; the user sees it in the preview;
- with `captureFeedback`, mirrors reports into Sentry as a non-primary sink, without attachments.

Put your own sink first if you want it to be the primary.

## Privacy

- Reading the manifest sends nothing about the user. `StaticConfig` sends a plain GET.
- The install id is a random UUID kept on the device. Rules see only its SHA-256
  (`installAllowlist`); rollouts hash it locally. `appOps.installHash()` shows the hash, so a
  tester can send it to you for an allowlist.
- Nothing is sent without a user tap. A report holds what the user typed and what `preview()`
  showed them. Context providers must not add anything the user should not see.
- Hooks never receive report text or emails.
- With `feedback.email = "hidden"` the SDK drops any email from the report.
- Storage is the app's private SharedPreferences. The queue keeps reports (and attachments) there
  until a sink takes them.
