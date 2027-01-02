# IAUTI Platform for Android

The Kotlin SDK. It reads your manifest on launch and decides on the device:
update outcome, notices, feedback form, review prompt. It follows [the spec](../spec/README.md)
and passes every case in `spec/conformance`.

Seven artifacts, group `com.iautilabs.platform`, version `0.8.0`:

| Artifact | What it is |
|---|---|
| `com.iautilabs.platform:core` | Pure Kotlin/JVM. Rules, plugin API, runtime, built-in plugins. |
| `com.iautilabs.platform:cloud` | Pure Kotlin/JVM. `PlatformCloud(key)`: manifest, feedback, check-ins and reply threads from IAUTI Platform Cloud. |
| `com.iautilabs.platform:android` | App info from `PackageManager`, `SharedPreferencesStorage`, Play Store links, `AccelerometerShake`. |
| `com.iautilabs.platform:review` | Google Play in-app review. Pulls the Play review library. |
| `com.iautilabs.platform:update` | Asks Google Play whether it has an update for this device (In-App Updates). Pulls the Play app-update library. |
| `com.iautilabs.platform:sentry` | Sentry glue. No dependency on `io.sentry`; you pass three calls in. |
| `com.iautilabs.platform:ui` | Optional Compose UI: update prompt, notices, feedback form and prompt, formatted text. Pulls Compose Material 3. |

`core` needs only `kotlinx-coroutines-core` and `kotlinx-serialization-json`. `android` adds no
Google Play Services. Min SDK 24.

## Install

The artifacts are on Maven Central. With `mavenCentral()` in your repositories (the default in new
Android projects):

```kotlin
dependencies {
    implementation("com.iautilabs.platform:core:0.8.0")
    implementation("com.iautilabs.platform:cloud:0.8.0")   // IAUTI Platform Cloud (or your own server)
    implementation("com.iautilabs.platform:android:0.8.0")
    implementation("com.iautilabs.platform:review:0.8.0")  // optional: Play in-app review
    implementation("com.iautilabs.platform:update:0.8.0")  // optional: no prompt before Play has the update
    implementation("com.iautilabs.platform:sentry:0.8.0")  // optional: Sentry tags and feedback mirror
    implementation("com.iautilabs.platform:ui:0.8.0")      // optional: ready-made Compose prompts
}
```

### Ready-made UI (`com.iautilabs.platform:ui`)

Optional. Skip it if you draw your own prompts: `ops.updates.state` and `ops.notices.state` give
you everything, including `format` (spec §10) and `parseText` for formatted bodies.

```kotlin
setContent {
    AppTheme {
        PlatformNotices(ops) { AppContent() }          // banners above, sheet notices as dialogs
        PlatformUpdatePrompt(ops)                      // or strings = UpdatePromptStrings(…), image = painterResource(R.drawable.update)
    }
}
```

- Plain text that can be dismissed uses a Material `AlertDialog`.
- Formatted text (`format: "markdown"`) uses a bottom sheet with native rendering: bold, italic,
  links and lists through `AnnotatedString`, no third-party Markdown library. `PlatformText(body,
  format)` is the same composable for your own screens.
- `required` and `block`, and notices that are not dismissible, show as full-screen dialogs that
  cannot be dismissed.
- Update opens the rule's `url` or the platform's `storeUrl`. Without one it opens this app's page
  in the Play app (`market://details?id=<package>`), or on the web if there is no Play app.
- `FeedbackForm(platform, screenshot = shot, onDone = { close() })` is a ready-made feedback form:
  kind chips, message, email as the manifest asks for it, an "Attach screenshot" switch and
  everything else that will be sent. Take the screenshot before you show it:
  `Screenshot.capture(activity)` (`com.iautilabs.platform:android`). `FeedbackFormStrings` holds
  its words.
- `PlatformFeedbackPrompt(ops, screenshot = { Screenshot.capture(activity) })` asks "Something went
  wrong" after an error and "Report a problem?" after a shake, and opens `FeedbackForm` in a dialog
  on "Report" (see [Feedback after an error or a shake](#feedback-after-an-error-or-a-shake)).
  `FeedbackPromptStrings` holds its words.

#### Languages

The UI ships its own text in **English, German, Romanian and Russian** as Android string
resources (`res/values`, `values-de`, `values-ro`, `values-ru` in the AAR), all named
`iauti_platform_…` so they never clash with yours. They follow the app's locale, including a
per-app language set with `AppCompatDelegate.setApplicationLocales`; English is the fallback.

- **Override one text**: pass it in the strings class. An empty field (the default) means the SDK's
  text, so you set only what you change:
  `PlatformUpdatePrompt(ops, strings = UpdatePromptStrings(later = stringResource(R.string.not_now)))`,
  `PlatformNotices(ops, close = stringResource(R.string.close)) { … }`.
- **Override or add through resources**: declare the same name in your app's `res/values*/strings.xml`,
  e.g. `<string name="iauti_platform_update_later">Not now</string>` in `values`, or every
  `iauti_platform_…` name in `values-fr` to add French. App resources win over library ones when
  Gradle merges them. The names are in the module's
  [`strings.xml`](../sdks/android/ui/src/main/res/values/strings.xml).
- `strings.localized()` (in Compose) or `strings.localized(context)` gives the class with every
  field filled, for your own screens.

Text from the manifest (titles, bodies, buttons) is picked per locale by the platform and is not
part of these resources.

## Quick start

Build one `IautiPlatform` in `Application.onCreate` and start it. `start()` never throws. It shows the
cached manifest first, then fetches. It returns after 1.5 s at most (`configTimeout(ms)`) with the
cached manifest if the fetch is slower. The fetch is not cancelled: it goes on in the background
(up to 30 s), and a manifest that lands then is cached and applied at once, so `manifest`,
`updates.state`, `notices.state` and the feedback config update and a new rule or kill switch
reaches installs on slow links. If the fetch fails, the cache stays.

```kotlin
class App : Application() {
    lateinit var platform: IautiPlatform

    override fun onCreate() {
        super.onCreate()
        val storage = SharedPreferencesStorage(this)
        platform = IautiPlatform.builder(app = "suitcase", info = AndroidPlatform.info(this))
            .use(storage)
            .use(PlatformCloud(key = "ipk_…", storage = storage))  // manifest, feedback, check-ins
            .use(playReviewPlugin { currentActivity })   // from com.iautilabs.platform:review
            .use(playUpdatePlugin(this))                 // from com.iautilabs.platform:update
            .facts { factsOf("plan" to billing.plan()) }  // optional, 300 ms budget
            .build()

        // On launch and on every return to the foreground: fresh manifest, check-in, queue.
        ProcessLifecycleOwner.get().lifecycle.addObserver(object : DefaultLifecycleObserver {
            override fun onStart(owner: LifecycleOwner) {
                owner.lifecycleScope.launch { platform.start() }
            }
        })
    }
}
```

Not on IAUTI Platform Cloud? Use `StaticConfig(url)` for the manifest and `WebhookSink(url)` for
feedback instead of `PlatformCloud`. `currentActivity` is yours to track (an
`ActivityLifecycleCallbacks` that keeps the resumed one). `start()` is safe to call again; sessions
are counted once per instance.

### IAUTI Platform Cloud, `identify` and check-ins

`PlatformCloud(key)` fills three ports with one public key (`ipk_…`; keys from before the rename
start with `aop_` and still work). It ships inside the app like a Sentry DSN.

- **Manifest**: `GET /v1/manifest` with `If-None-Match`. The last manifest and its ETag are kept in
  the `storage` you pass, so after a relaunch a 304 costs a few bytes. Offline, the runtime keeps
  its cached manifest.
- **Feedback**: `POST /v1/reports` with the report and, next to it, the install id. Screenshots go
  as base64 (up to 3 × 5 MB). The queue retries 408, 429, 5xx and network errors
  (`RetryableException`); other statuses are final (`CloudRejectedException`).
- **Check-ins** (spec §12): after `start()`, after `updates.check()`, when the final update
  decision changes and after `identify`. An unchanged check-in is skipped for 12 h
  (`builder.presenceInterval(ms)`). A failed one is not queued; the next start sends a fresh one.

```kotlin
// after sign-in
platform.identify(userId = user.id, traits = mapOf("plan" to "pro"))
// when the FCM token arrives
platform.identify(pushToken = token, pushTokenType = PushTokenType.FCM)
// on sign-out: the install stays counted, anonymously
platform.resetIdentity()
```

`userId` and `pushToken` replace, `traits` merge (strings, numbers, booleans). The identity is
stored on the device and sent with every check-in. `platform.presenceSnapshot()` returns what
the next check-in would send. In tests, `platform.awaitBackgroundCheckIn()` waits for the one
`start()` sent.

With a push token the dashboard can remind outdated installs to update (Push reminders). On a
tap, `PlayStoreUrl.openUpdateReminder(context, data)` (`:android`) opens the store link the
reminder carries and returns `false` for your own notifications; `UpdateNotification.fromData(data)`
(`:core`) only reads it:

```kotlin
override fun onCreate(savedInstanceState: Bundle?) {
    val extras = intent.extras?.let { b -> b.keySet().associateWith { b.getString(it) } } ?: emptyMap()
    if (PlayStoreUrl.openUpdateReminder(this, extras)) return finish()
}
```

Leave pieces out with `PlatformCloud(key, config = false)` (keep Firebase Remote Config for the
manifest) or `presence = false`. The default host is IAUTI Platform Cloud,
`https://api.iautilabs.com/functions/v1/platform-api` (`PlatformCloud.DEFAULT_HOST`). Self-hosted:
`PlatformCloud(key, host = "https://…/functions/v1/platform-api")`.
Replies to a report: `cloud.messages(threadToken)` and `cloud.reply(threadToken, body)`, with the
token from `SubmitResult.Queued.threadToken`. Networking is `HttpURLConnection` without its cache;
pass `transport = HttpTransport { … }` to use OkHttp.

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

### Feedback after an error or a shake

With `feedback.onError` or `feedback.shake` in the manifest, the SDK raises a **prompt**
(spec §9.1): `feedback.prompt`, a `StateFlow<FeedbackPrompt?>` with `trigger` (`ERROR`, `SHAKE`),
and for errors `errorName`, `eventId` and `source`.

```kotlin
val ops = IautiPlatform.builder("suitcase", AndroidPlatform.info(context))
    .use(AccelerometerShake(context))   // com.iautilabs.platform:android
    // …
    .build()

setContent { PlatformFeedbackPrompt(ops, screenshot = { Screenshot.capture(this) }) }

// anywhere an error is caught
try { sync() } catch (e: IOException) { ops.feedback.reportError(e, source = "sync") }
```

- `reportError(error, eventId, source)` raises a prompt only when the manifest sets `onError`,
  `start()` finished, no error prompt was raised in the last 5 minutes
  (`builder.errorPromptCooldown(ms)`) and no fresher prompt is up. It returns whether it did and is
  safe from any thread. `reportError(name = "…")` takes a type name instead of the throwable.
- Only the throwable's simple class name (`IOException`) is kept, never its message or stack.
  Names, event ids and sources that do not look like identifiers are dropped. A report sent while
  the prompt is up gets `trigger: error`, `error.name`, `error.source` and `sentry.event` in its
  context, shown in the preview. `feedback.dismissPrompt()` forgets the prompt; a sent report
  clears it.
- Shakes: `AccelerometerShake(context, thresholdG = 2.6f)` registers the accelerometer only while
  someone collects `feedback.prompt` and the manifest sets `feedback.shake`. No permission needed.
  Detect shakes yourself? Call `feedback.shake()`.
- Your own UI: `val prompt by ops.feedback.prompt.collectAsState()`, ask, open your form; call
  `dismissPrompt()` when the user says no.
- With Sentry, `sentryPlugin(promptOnError = SentryErrors())` raises the prompt for every error
  Sentry captures; see [Sentry](#sentry).

#### Triggers, the screenshot and the user's switch

`feedback.triggers` (see [Concepts](concepts.md#feedback-and-privacy)) sets per trigger the
`action` (`ASK`, `FORM`), `kind` and `screenshotMode`; the prompt carries them and, for mode
`ATTACH`, `screenshot`, the screen captured when it fired.

```kotlin
IautiPlatform.builder("suitcase", AndroidPlatform.info(context))
    .use(AccelerometerShake(context))
    .use(ActivityScreenCapture(application))  // captures the top activity for mode ATTACH
    .use(SystemScreenshots(application))      // the screenshot trigger, Android 14+
```

- `SystemScreenshots` uses `Activity.registerScreenCaptureCallback`, which needs
  `<uses-permission android:name="android.permission.DETECT_SCREEN_CAPTURE" />` in **your** app's
  manifest. Without it, or before Android 14, the trigger never fires.
- `PlatformFeedbackPrompt` opens the form straight away for `FORM` and asks first for `ASK`. The
  form shows the screenshot with a "Remove screenshot" button and a switch per trigger the
  manifest lets users turn off.
- Your own UI: `ops.feedback.switches` (a `StateFlow<List<FeedbackTriggerSwitch>>`),
  `triggerEnabled(FeedbackTrigger.SHAKE)`, `setTriggerEnabled(FeedbackTrigger.SHAKE, false)`
  (kept on the device), `screenshotTaken()` to fire the screenshot trigger yourself.
- Hooks get the prompt with the screenshot's data removed.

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
| `PlatformCloud(key, host, config, feedback, presence, storage, transport)` | `ConfigSource`, `FeedbackSink`, `PresenceSink` | `com.iautilabs.platform:cloud`. IAUTI Platform Cloud or a self-hosted server. |
| `StaticConfig(url, headers, timeoutMs)` | `ConfigSource` | `HttpURLConnection`. Sends `If-None-Match`; a 304 keeps the cache. Sends nothing about the user. Connect and read time out after 10 s each, so a fetch that outlives `start()`'s budget can still finish in the background. |
| `BundledConfig(json)` | `ConfigSource` | A manifest in the app. For tests, previews, or offline-only apps. |
| `WebhookSink(url, headers)` | `FeedbackSink` | POSTs the spec §11 JSON. `Idempotency-Key` = report id. 408/429/5xx/network retry; other 4xx are permanent. |
| `MemoryStorage()` | `KeyValueStorage` | The default. Nothing survives a restart. |
| `SharedPreferencesStorage(context)` | `KeyValueStorage` | `com.iautilabs.platform:android`. Private file `iauti-platform`. |
| `PlayReviewPresenter { activity }` / `playReviewPlugin { activity }` | `ReviewPresenter` | `com.iautilabs.platform:review`. Play In-App Review. |
| `PlayUpdateSource(context)` / `playUpdatePlugin(context)` | `StoreVersionSource` | `com.iautilabs.platform:update`. See [Is the update on Play yet?](#is-the-update-on-play-yet) |
| `sentryPlugin(...)` | hooks, context, sink, error source | `com.iautilabs.platform:sentry`. See below. |
| `AccelerometerShake(context, thresholdG, minIntervalMs)` | `ShakeSource` | `com.iautilabs.platform:android`. Shakes for the feedback prompt, sensor on only while the prompt is collected. |

`AndroidPlatform.info(context)` fills `AppInfo`: `versionName`, `versionCode`, `Build.VERSION.RELEASE`,
locale and region, and the install source: `dev` for debuggable builds, otherwise
`AndroidPlatform.installSourceFromInstaller(installer)`: `play` for `com.android.vending`,
`sideload` for no installer or the system package installer, `unknown` for other stores (the same
mapping as the React Native SDK).

`PlayStoreUrl.web(packageName)` gives the `storeUrl` for your manifest.
`PlayStoreUrl.open(context, url)` opens the Play app, or the browser.

### Is the update on Play yet?

With `playUpdatePlugin(context)` a recommended or required update shows only once Google Play has
an update **for this device and account**: not while the release is in review, and not before a
staged rollout reaches the user (`store_not_ready` until then). It only asks Play; it never starts
Play's own update flow. `block` is never held back.

- Play says whether there is an update, not its version name. If it serves an update older than
  your manifest's target, the prompt shows.
- The Play app caches its answer, so a prompt can come some hours after the release is live.
- When Play cannot tell (no Play Store, a sideloaded or debug build) or does not answer in time,
  the manifest decides alone, as without the plugin.

## Plugins

A plugin is a `Plugin` with a name, an `apiVersion` (now `1`) and any of these:

| Field | Port | When several plugins set it |
|---|---|---|
| `configSource` | `ConfigSource` | last `use()` wins |
| `storeVersionSource` | `StoreVersionSource` | last wins |
| `reviewPresenter` | `ReviewPresenter` | last wins |
| `storage` | `KeyValueStorage` | last wins |
| `presence` | `PresenceSink` | last wins |
| `shake` | `ShakeSource` | last wins |
| `errorSource` | `ErrorSource` | last wins |
| `feedbackSinks` | `FeedbackSink` | all kept; the first is the primary |
| `facts` | `suspend () -> Facts` | all run, merged in order |
| `reportContext` | `suspend () -> Map<String, String>` | all run, merged in order |
| `hooks` | `Hooks` | all called |

The builder refuses a plugin whose `apiVersion` is higher than the SDK's.
A report counts as sent when the primary sink takes it. Other sinks are mirrors: they get the
report too, best effort. A sink with `acceptsAttachments = false` gets the report without files.

Hooks get ids and outcomes, never report text or emails:
`onConfig`, `onUpdateOutcome`, `onReportQueued`, `onReportSent`, `onReportFailed`,
`onReviewMoment`, `onError`, `onFeedbackPrompt`.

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
import io.sentry.SentryLevel
import io.sentry.SentryOptions
import io.sentry.android.core.SentryAndroid
import io.sentry.protocol.Feedback
import io.sentry.protocol.SentryId

// Optional: offer the feedback form after an error Sentry captures.
val sentryErrors = SentryErrors()
SentryAndroid.init(context) { options ->
    options.beforeSend = SentryOptions.BeforeSendCallback { event, _ ->
        // Only the exception type and the event id are passed on. Return the event unchanged.
        sentryErrors.forward(
            eventId = event.eventId.toString(),
            exceptionType = event.exceptions?.lastOrNull()?.type,
            isError = event.level == SentryLevel.ERROR || event.level == SentryLevel.FATAL,
        )
        event
    }
}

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
    promptOnError = sentryErrors,
)

IautiPlatform.builder("suitcase", info).use(sentry)
```

It does up to four things:

- tags `platform.rule`, `platform.outcome` and `platform.manifest` on every update outcome, so a crash
  shows which rule the user was under;
- adds `sentry.event` (the last event id) to each report's context; the user sees it in the preview;
- with `captureFeedback`, mirrors reports into Sentry as a non-primary sink, without attachments;
- with `promptOnError`, each error or fatal event Sentry captures calls `feedback.reportError`
  (manifest `feedback.onError`, at most one prompt per 5 minutes); the report sent next carries that
  event as `sentry.event`, ahead of `lastEventId`, and `error.source: sentry`.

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
