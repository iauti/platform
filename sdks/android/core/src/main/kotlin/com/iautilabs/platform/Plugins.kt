package com.iautilabs.platform

/** What the app knows about itself. Platform adapters build it (`AndroidPlatform.info(context)`). */
public data class AppInfo(
    val platform: String = "android",
    val version: String,
    val build: Long? = null,
    val osVersion: String? = null,
    val locale: String? = null,
    val region: String? = null,
    /** `appstore`, `testflight`, `play`, `sideload`, `dev`, `unknown`. */
    val installSource: String? = null,
)

/** Where the manifest comes from. Return the JSON text, or null to keep the cached copy. Throwing also keeps it. */
public interface ConfigSource {
    public suspend fun load(info: AppInfo): String?
}

/** A sink throws this when trying again later may work (offline, 5xx, 429). Anything else is permanent. */
public open class RetryableException(message: String? = null, cause: Throwable? = null) : Exception(message, cause)

/** What a sink returns when it took the report. */
public data class SinkResult(
    val reference: String? = null,
    /** Lets the app read replies later (`PlatformCloud.messages`). */
    val threadToken: String? = null,
)

/** What the runtime knows about the sender, kept out of the report (the user does not see it in the preview). */
public data class SinkMeta(
    /** The same random install id check-ins send, so a backend can link the report to its install. */
    val installId: String? = null,
)

/** Receives feedback reports. [FeedbackReport.id] is an idempotency key: a report may arrive twice. */
public interface FeedbackSink {
    public val name: String
    public val acceptsAttachments: Boolean
    public suspend fun submit(report: FeedbackReport): SinkResult

    /** What the queue calls. Override it when the sink wants the install id; the default forwards to [submit]. */
    public suspend fun submit(report: FeedbackReport, meta: SinkMeta): SinkResult = submit(report)
}

/** The version the store serves now, or null when unknown. */
public interface StoreVersionSource {
    public suspend fun latestVersion(info: AppInfo): String?
}

/** Shows the store's own review prompt. */
public interface ReviewPresenter {
    public suspend fun requestReview()
}

/** String key-value persistence for install id, caches, dismissals, the report queue. */
public interface KeyValueStorage {
    public suspend fun get(key: String): String?
    public suspend fun set(key: String, value: String)
    public suspend fun remove(key: String)
}

/**
 * Calls back when the user shakes the device (`AccelerometerShake` in the android artifact). The
 * runtime listens only while someone collects `feedback.prompt` and the manifest sets `feedback.shake`.
 */
public fun interface ShakeSource {
    /** Start listening; stop when the returned handle is closed. The listener may run on any thread. */
    public fun onShake(listener: () -> Unit): AutoCloseable
}

/**
 * Calls back when the user takes a system screenshot (`SystemScreenshots` in the android artifact,
 * Android 14+). The runtime listens only while someone collects `feedback.prompt` and the
 * screenshot trigger is on.
 */
public fun interface ScreenshotSource {
    /** The listener may run on any thread. */
    public fun onScreenshot(listener: () -> Unit): AutoCloseable
}

/** Captures what the user sees, for triggers with `screenshot: attach` (`ActivityScreenCapture`). */
public fun interface ScreenCapture {
    public suspend fun capture(): Attachment?
}

/** An error an error tracker captured: what was thrown and the tracker's event id, never the message. */
public data class CapturedError(
    /** The error's type, e.g. `IllegalStateException`. */
    val errorName: String? = null,
    /** The tracker's event id (Sentry), so a report links to the crash. */
    val eventId: String? = null,
)

/**
 * An error tracker's captured errors (Sentry's `promptOnError`). The runtime listens while the
 * manifest sets `feedback.onError` and passes each one to `feedback.reportError`.
 */
public interface ErrorSource {
    /** Becomes the prompt's `source`, e.g. `sentry`. */
    public val name: String

    /** The listener may run on any thread. */
    public fun onError(listener: (CapturedError) -> Unit): AutoCloseable
}

/** Supplies extra facts before evaluation. Bounded by the facts timeout (300 ms by default). */
public typealias FactsProvider = suspend () -> Facts

/** Adds entries to a report's context. Everything it returns is shown to the user before sending. */
public typealias ReportContextProvider = suspend () -> Map<String, String>

public enum class ConfigOrigin { CACHE, NETWORK }

public data class ConfigEvent(val manifestVersion: Long?, val origin: ConfigOrigin)

public data class UpdateOutcomeEvent(val result: UpdateResult, val manifestVersion: Long?)

/**
 * Lifecycle callbacks. Hooks receive ids and outcomes, never report text or emails.
 * A hook that throws is reported to [onError] (never to itself) and otherwise ignored.
 */
public data class Hooks(
    val onConfig: ((ConfigEvent) -> Unit)? = null,
    val onUpdateOutcome: ((UpdateOutcomeEvent) -> Unit)? = null,
    val onReportQueued: ((reportId: String) -> Unit)? = null,
    val onReportSent: ((reportId: String, sink: String) -> Unit)? = null,
    val onReportFailed: ((reportId: String, sink: String, permanent: Boolean) -> Unit)? = null,
    val onReviewMoment: ((momentId: String, shown: Boolean, reason: ReviewReason) -> Unit)? = null,
    val onError: ((where: String, error: Throwable) -> Unit)? = null,
    /** A feedback prompt was raised (shake, screenshot or error). Ids and names only: a pre-attached screenshot comes without its data. */
    val onFeedbackPrompt: ((FeedbackPrompt) -> Unit)? = null,
)

/** Anything that can install itself as a [Plugin] (`PlatformCloud`, …): pass it to `Builder.use`. */
public interface PluginProvider {
    public fun asPlugin(): Plugin
}

/**
 * A bundle of ports and hooks. Single-claim ports (config source, store version source, review
 * presenter, storage, presence, shake, error source, screenshots, screen capture): the last `use()` wins. Feedback sinks, facts, report context and hooks
 * accumulate; the first sink is the primary.
 */
public data class Plugin(
    val name: String,
    val apiVersion: Int = API_VERSION,
    val configSource: ConfigSource? = null,
    val feedbackSinks: List<FeedbackSink> = emptyList(),
    val storeVersionSource: StoreVersionSource? = null,
    val reviewPresenter: ReviewPresenter? = null,
    val storage: KeyValueStorage? = null,
    val facts: FactsProvider? = null,
    val reportContext: ReportContextProvider? = null,
    val hooks: Hooks? = null,
    /** Receives check-ins (spec §12). */
    val presence: PresenceSink? = null,
    /** Device shakes for the feedback prompt. */
    val shake: ShakeSource? = null,
    /** Captured errors for the feedback prompt (Sentry). */
    val errorSource: ErrorSource? = null,
    /** System screenshots for the `screenshot` trigger. */
    val screenshots: ScreenshotSource? = null,
    /** Screen captures for `screenshot: attach`. */
    val screenCapture: ScreenCapture? = null,
) {
    public companion object {
        /** The plugin API this SDK speaks. Plugins asking for a higher one are refused. */
        public const val API_VERSION: Int = 1
    }
}
