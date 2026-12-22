package com.iautilabs.platform.cloud

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

public class HttpRequest(
    public val method: String,
    public val url: String,
    public val headers: Map<String, String>,
    public val body: ByteArray? = null,
) {
    public fun header(name: String): String? = headers.entries.firstOrNull { it.key.equals(name, ignoreCase = true) }?.value
    public fun bodyText(): String? = body?.toString(Charsets.UTF_8)
}

public class HttpResponse(
    public val status: Int,
    /** Header names in lower case. */
    public val headers: Map<String, String> = emptyMap(),
    public val body: ByteArray = ByteArray(0),
) {
    public fun header(name: String): String? = headers[name.lowercase()]
    public fun text(): String = body.toString(Charsets.UTF_8)
}

/** Sends one HTTP request; throws [IOException] when there is no answer. Tests pass a fake. */
public fun interface HttpTransport {
    public suspend fun send(request: HttpRequest): HttpResponse
}

/**
 * [HttpURLConnection] without its response cache: `PlatformCloud` revalidates the manifest with
 * its own ETag. No extra dependency (the core's static config uses the same).
 */
public class UrlConnectionTransport(
    private val connectTimeoutMs: Int = 10_000,
    private val readTimeoutMs: Int = 30_000,
) : HttpTransport {
    override suspend fun send(request: HttpRequest): HttpResponse = withContext(Dispatchers.IO) {
        val connection = URL(request.url).openConnection() as HttpURLConnection
        try {
            connection.requestMethod = request.method
            connection.useCaches = false
            connection.connectTimeout = connectTimeoutMs
            connection.readTimeout = readTimeoutMs
            request.headers.forEach { (k, v) -> connection.setRequestProperty(k, v) }
            request.body?.let { body ->
                connection.doOutput = true
                connection.setFixedLengthStreamingMode(body.size)
                connection.outputStream.use { it.write(body) }
            }
            val status = connection.responseCode
            val stream = try {
                connection.inputStream
            } catch (_: IOException) {
                connection.errorStream
            }
            val body = stream?.use { it.readBytes() } ?: ByteArray(0)
            val headers = connection.headerFields.entries
                .filter { it.key != null && it.value.isNotEmpty() }
                .associate { it.key.lowercase() to it.value.joinToString(", ") }
            HttpResponse(status, headers, body)
        } finally {
            connection.disconnect()
        }
    }
}
