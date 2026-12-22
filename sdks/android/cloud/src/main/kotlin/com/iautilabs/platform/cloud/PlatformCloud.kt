package com.iautilabs.platform.cloud

import com.iautilabs.platform.AppInfo
import com.iautilabs.platform.ConfigSource
import com.iautilabs.platform.FeedbackReport
import com.iautilabs.platform.FeedbackSink
import com.iautilabs.platform.KeyValueStorage
import com.iautilabs.platform.MemoryStorage
import com.iautilabs.platform.Plugin
import com.iautilabs.platform.PluginProvider
import com.iautilabs.platform.PresenceSink
import com.iautilabs.platform.PresenceSnapshot
import com.iautilabs.platform.RetryableException
import com.iautilabs.platform.SinkMeta
import com.iautilabs.platform.SinkResult
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import java.io.IOException
import java.net.URLEncoder

/** The server refused a request for good (400, 401, 404, 413…); trying again will not help. */
public class CloudRejectedException(public val status: Int, message: String) : IllegalStateException(message)

/**
 * IAUTI Platform Cloud (or your self-hosted IAUTI Platform server) in one plugin: the manifest,
 * feedback reports with screenshots, reply threads and install check-ins, authenticated with the
 * project's public key.
 *
 * ```
 * val platform = IautiPlatform.builder(app = "suitcase", info = AndroidPlatform.info(context))
 *     .use(SharedPreferencesStorage(context))
 *     .use(PlatformCloud(key = "ipk_…", storage = SharedPreferencesStorage(context)))
 *     .build()
 * ```
 *
 * - Manifest: `GET /v1/manifest` with `If-None-Match`. The last manifest and its ETag are kept in
 *   [storage], so a 304 after a relaunch costs a few bytes. Offline, the runtime keeps its cache.
 * - Feedback: `POST /v1/reports` with `{ report, installId }`, screenshots as base64 (up to 3 ×
 *   5 MB; the server skips larger ones). 408, 429, 5xx and network errors are [RetryableException]s
 *   (the runtime's queue tries again); other statuses are final.
 * - Check-ins: `POST /v1/check-in` (spec §12). `platform.identify(…)` adds who the install is.
 *
 * The key ships inside the app like a Sentry DSN: it can read this project's manifest and add
 * check-ins and reports, nothing else.
 */
public class PlatformCloud(
    /** The project's public key (`ipk_…`) from the dashboard. Safe to ship in the app. */
    public val key: String,
    /** Base URL of the API. Default: IAUTI Platform Cloud. */
    host: String = DEFAULT_HOST,
    /** Leave out pieces you get elsewhere (Firebase Remote Config for the manifest, no check-ins). */
    private val config: Boolean = true,
    private val feedback: Boolean = true,
    private val presence: Boolean = true,
    /** Where the last manifest and its ETag are kept. Pass `SharedPreferencesStorage(context)`. */
    private val storage: KeyValueStorage = MemoryStorage(),
    private val transport: HttpTransport = UrlConnectionTransport(),
) : PluginProvider {
    public companion object {
        /** The hosted IAUTI Platform Cloud API. Self-hosters pass their own `host`. */
        public const val DEFAULT_HOST: String = "https://vrikczqbetcgztgczzlt.supabase.co/functions/v1/platform-api"
    }

    public val host: String = host.trimEnd('/')
    public val name: String = "platform-cloud"

    /** The ports this plugin fills; [asPlugin] installs the ones you kept. */
    public val configSource: ConfigSource = object : ConfigSource {
        override suspend fun load(info: AppInfo): String? = loadManifest()
    }
    public val feedbackSink: FeedbackSink = object : FeedbackSink {
        override val name: String = this@PlatformCloud.name
        override val acceptsAttachments: Boolean = true
        override suspend fun submit(report: FeedbackReport): SinkResult = submitReport(report, null)
        override suspend fun submit(report: FeedbackReport, meta: SinkMeta): SinkResult = submitReport(report, meta.installId)
    }
    public val presenceSink: PresenceSink = object : PresenceSink {
        override val name: String = this@PlatformCloud.name
        override suspend fun report(snapshot: PresenceSnapshot): Unit = checkIn(snapshot)
    }

    private val prefix = "platform-cloud.${key.takeLast(8)}.manifest"
    private val cacheMutex = Mutex()
    private var restored = false
    private var etag: String? = null
    private var lastManifest: String? = null

    override fun asPlugin(): Plugin = Plugin(
        name = name,
        configSource = if (config) configSource else null,
        feedbackSinks = if (feedback) listOf(feedbackSink) else emptyList(),
        presence = if (presence) presenceSink else null,
    )

    // ---- manifest -------------------------------------------------------------------------------

    /** The live manifest; the kept copy on 304. Throws on network errors and non-2xx answers. */
    private suspend fun loadManifest(): String? {
        val (tag, cached) = cached()
        val headers = if (tag != null && cached != null) mapOf("If-None-Match" to tag) else emptyMap()
        val response = call("GET", "/v1/manifest", headers = headers)
        if (response.status == 304) return cached
        check(response, "manifest")
        val body = response.text()
        val newTag = response.header("etag")
        cacheMutex.withLock {
            etag = newTag
            lastManifest = body
        }
        if (newTag != null) {
            storage.set("$prefix.etag", newTag)
            storage.set("$prefix.body", body)
        } else {
            storage.remove("$prefix.etag")
            storage.remove("$prefix.body")
        }
        return body
    }

    private suspend fun cached(): Pair<String?, String?> = cacheMutex.withLock {
        if (!restored) {
            restored = true
            if (etag == null) etag = storage.get("$prefix.etag")
            if (lastManifest == null) lastManifest = storage.get("$prefix.body")
        }
        etag to lastManifest
    }

    // ---- feedback -------------------------------------------------------------------------------

    /**
     * `POST /v1/reports`. The install id travels next to the report, not in it (the user previewed
     * the report). Sending the same report id again is a no-op on the server.
     */
    private suspend fun submitReport(report: FeedbackReport, installId: String?): SinkResult {
        val response = call("POST", "/v1/reports", body = reportBody(report, installId))
        check(response, "report")
        val token = try {
            ((Json.parseToJsonElement(response.text()) as? JsonObject)?.get("threadToken") as? JsonPrimitive)
                ?.takeIf { it.isString }?.content
        } catch (_: Exception) {
            null
        }
        return SinkResult(threadToken = token)
    }

    // ---- threads --------------------------------------------------------------------------------

    /** The conversation on a report this device sent (`SubmitResult.Queued.threadToken`). Unknown: empty. */
    public suspend fun messages(threadToken: String): List<ThreadMessage> {
        val response = call("GET", "/v1/threads/${encode(threadToken)}")
        if (response.status == 404) return emptyList()
        check(response, "thread")
        val list = Json.parseToJsonElement(response.text()) as? JsonArray ?: return emptyList()
        return list.mapNotNull { ThreadMessage.fromJson(it as? JsonObject) }
    }

    /** Adds the user's answer to a report thread. */
    public suspend fun reply(threadToken: String, body: String) {
        val text = body.trim()
        if (text.isEmpty()) return
        val payload = buildJsonObject { put("body", text) }.toString().toByteArray(Charsets.UTF_8)
        check(call("POST", "/v1/threads/${encode(threadToken)}", body = payload), "reply")
    }

    // ---- check-ins ------------------------------------------------------------------------------

    /** `POST /v1/check-in` with the spec §12 snapshot. */
    private suspend fun checkIn(snapshot: PresenceSnapshot) {
        check(call("POST", "/v1/check-in", body = snapshot.toJson().toByteArray(Charsets.UTF_8)), "check-in")
    }

    // ---- HTTP -----------------------------------------------------------------------------------

    private suspend fun call(
        method: String,
        path: String,
        body: ByteArray? = null,
        headers: Map<String, String> = emptyMap(),
    ): HttpResponse {
        val all = LinkedHashMap<String, String>()
        all["x-platform-key"] = key
        all["Accept"] = "application/json"
        if (body != null) all["Content-Type"] = "application/json; charset=utf-8"
        all.putAll(headers)
        return try {
            transport.send(HttpRequest(method, host + path, all, body))
        } catch (e: CancellationException) {
            throw e
        } catch (e: IOException) {
            throw RetryableException("$path network error", e)
        }
    }

    /** 2xx and 304 pass; 408, 429, 5xx: retry later; anything else is final. */
    private fun check(response: HttpResponse, what: String) {
        val status = response.status
        if (status in 200..299 || status == 304) return
        if (status == 408 || status == 429 || status >= 500) throw RetryableException("$what HTTP $status")
        throw CloudRejectedException(status, "$what HTTP $status")
    }

    private fun encode(value: String) = URLEncoder.encode(value, "UTF-8")
}

internal fun reportBody(report: FeedbackReport, installId: String?): ByteArray = buildJsonObject {
    put("report", Json.parseToJsonElement(report.toJson()))
    installId?.let { put("installId", it) }
}.toString().toByteArray(Charsets.UTF_8)

/** One message in a report thread. [at] is ISO 8601. */
public data class ThreadMessage(val id: String, val fromTeam: Boolean, val body: String, val at: String) {
    internal companion object {
        fun fromJson(o: JsonObject?): ThreadMessage? {
            fun s(key: String) = (o?.get(key) as? JsonPrimitive)?.takeIf { it.isString }?.content
            val from = s("from") ?: return null
            if (from != "team" && from != "user") return null
            return ThreadMessage(s("id") ?: return null, from == "team", s("body") ?: return null, s("at") ?: "")
        }
    }
}
