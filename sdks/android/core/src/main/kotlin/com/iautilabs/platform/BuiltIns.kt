package com.iautilabs.platform

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.ConcurrentHashMap

/**
 * Reads the manifest from a static URL (the IAUTI Platform CDN, S3, a Supabase bucket, GitHub Pages).
 * Sends `If-None-Match` with the last ETag; a 304 returns null so the cached manifest stays.
 * Sends nothing about the user.
 *
 * [timeoutMs] bounds the connect and the read each. It is longer than the runtime's config
 * timeout on purpose: `start()` returns at its budget with the cached manifest, and a fetch still
 * running then finishes in the background and is applied when it lands.
 */
public class StaticConfig(
    private val url: String,
    private val headers: Map<String, String> = emptyMap(),
    private val timeoutMs: Int = 10_000,
) : ConfigSource {
    @Volatile private var etag: String? = null

    override suspend fun load(info: AppInfo): String? = withContext(Dispatchers.IO) {
        val connection = URL(url).openConnection() as HttpURLConnection
        try {
            connection.connectTimeout = timeoutMs
            connection.readTimeout = timeoutMs
            connection.setRequestProperty("Accept", "application/json")
            headers.forEach { (k, v) -> connection.setRequestProperty(k, v) }
            etag?.let { connection.setRequestProperty("If-None-Match", it) }
            when (val code = connection.responseCode) {
                HttpURLConnection.HTTP_NOT_MODIFIED -> null
                in 200..299 -> {
                    val body = connection.inputStream.use { it.readBytes().toString(Charsets.UTF_8) }
                    etag = connection.getHeaderField("ETag")
                    body
                }
                else -> throw IOException("manifest fetch failed: HTTP $code")
            }
        } finally {
            connection.disconnect()
        }
    }
}

/** A manifest shipped inside the app: for tests, previews, or as the only source. */
public class BundledConfig(private val json: String) : ConfigSource {
    override suspend fun load(info: AppInfo): String = json
}

/**
 * POSTs each report as JSON (spec §11) to [url] with `Idempotency-Key: <report id>`.
 * 2xx takes it; 408, 429, 5xx and network errors retry; other statuses are permanent.
 */
public class WebhookSink(
    private val url: String,
    private val headers: Map<String, String> = emptyMap(),
    override val name: String = "webhook",
    override val acceptsAttachments: Boolean = true,
    private val timeoutMs: Int = 10_000,
) : FeedbackSink {
    override suspend fun submit(report: FeedbackReport): SinkResult = withContext(Dispatchers.IO) {
        val body = report.toJson().toByteArray(Charsets.UTF_8)
        val connection = try {
            URL(url).openConnection() as HttpURLConnection
        } catch (e: IOException) {
            throw RetryableException("webhook unreachable", e)
        }
        try {
            connection.requestMethod = "POST"
            connection.doOutput = true
            connection.connectTimeout = timeoutMs
            connection.readTimeout = timeoutMs
            connection.setRequestProperty("Content-Type", "application/json; charset=utf-8")
            connection.setRequestProperty("Idempotency-Key", report.id)
            headers.forEach { (k, v) -> connection.setRequestProperty(k, v) }
            connection.setFixedLengthStreamingMode(body.size)
            connection.outputStream.use { it.write(body) }
            val code = connection.responseCode
            when {
                code in 200..299 -> SinkResult(reference = connection.getHeaderField("Location"))
                code == 408 || code == 429 || code >= 500 -> throw RetryableException("webhook HTTP $code")
                else -> throw IllegalStateException("webhook rejected the report: HTTP $code")
            }
        } catch (e: IOException) {
            throw RetryableException("webhook network error", e)
        } finally {
            connection.disconnect()
        }
    }
}

/** Keeps everything in memory. The default when no storage is installed: nothing survives a restart. */
public class MemoryStorage : KeyValueStorage {
    private val values = ConcurrentHashMap<String, String>()
    override suspend fun get(key: String): String? = values[key]
    override suspend fun set(key: String, value: String) {
        values[key] = value
    }
    override suspend fun remove(key: String) {
        values.remove(key)
    }
}
