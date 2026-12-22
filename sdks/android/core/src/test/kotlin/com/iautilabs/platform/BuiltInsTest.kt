package com.iautilabs.platform

import com.sun.net.httpserver.HttpServer
import kotlinx.coroutines.runBlocking
import java.net.InetSocketAddress
import java.util.Collections
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertNull

class BuiltInsTest {
    private val server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
    private val seen = Collections.synchronizedList(mutableListOf<Map<String, String?>>())
    private var status = 200

    init {
        server.createContext("/manifest.json") { ex ->
            seen += mapOf("If-None-Match" to ex.requestHeaders.getFirst("If-None-Match"))
            if (ex.requestHeaders.getFirst("If-None-Match") == "\"v7\"") {
                ex.sendResponseHeaders(304, -1)
            } else {
                val body = """{"schemaVersion":1,"manifestVersion":7}""".toByteArray()
                ex.responseHeaders.add("ETag", "\"v7\"")
                ex.sendResponseHeaders(200, body.size.toLong())
                ex.responseBody.use { it.write(body) }
            }
            ex.close()
        }
        server.createContext("/hook") { ex ->
            val body = ex.requestBody.readBytes().toString(Charsets.UTF_8)
            seen += mapOf(
                "Idempotency-Key" to ex.requestHeaders.getFirst("Idempotency-Key"),
                "Authorization" to ex.requestHeaders.getFirst("Authorization"),
                "body" to body,
            )
            ex.sendResponseHeaders(status, -1)
            ex.close()
        }
        server.start()
    }

    private val base = "http://127.0.0.1:${server.address.port}"
    private val info = AppInfo(version = "1.0.0")

    @AfterTest
    fun stop() = server.stop(0)

    @Test
    fun staticConfigUsesETags() = runBlocking {
        val source = StaticConfig("$base/manifest.json")
        assertEquals(7L, Manifest.parse(source.load(info)!!)?.manifestVersion)
        assertNull(source.load(info)) // 304: keep the cache
        assertEquals(listOf(null, "\"v7\""), seen.map { it["If-None-Match"] })
    }

    @Test
    fun staticConfigThrowsOnHttpErrors() = runBlocking {
        assertFailsWith<java.io.IOException> { StaticConfig("$base/missing").load(info) }
        Unit
    }

    private val report = FeedbackReport(
        id = "6f1c", kind = "bug", message = "The export button does nothing", email = null,
        context = mapOf("screen" to "export"), attachments = emptyList(),
        app = ReportApp("suitcase", "android", "0.2.0", 41, "14", "de-AT"),
        update = ReportUpdate("nudge-half", Outcome.RECOMMENDED, 7), createdAt = "2026-12-22T10:00:00Z",
    )

    @Test
    fun webhookPostsTheReportWithAnIdempotencyKey() = runBlocking {
        val sink = WebhookSink("$base/hook", headers = mapOf("Authorization" to "Bearer t"))
        sink.submit(report)
        val request = seen.single()
        assertEquals("6f1c", request["Idempotency-Key"])
        assertEquals("Bearer t", request["Authorization"])
        assertEquals(report, FeedbackReport.fromJson(request["body"]!!))
        assertEquals(
            """{"id":"6f1c","kind":"bug","message":"The export button does nothing","email":null,"context":{"screen":"export"},"attachments":[],"app":{"id":"suitcase","platform":"android","version":"0.2.0","build":41,"osVersion":"14","locale":"de-AT"},"update":{"ruleId":"nudge-half","outcome":"recommended","manifestVersion":7},"createdAt":"2026-12-22T10:00:00Z"}""",
            request["body"],
        )
    }

    @Test
    fun webhookClassifiesFailures() = runBlocking {
        val sink = WebhookSink("$base/hook")
        status = 503
        assertFailsWith<RetryableException> { sink.submit(report) }
        status = 429
        assertFailsWith<RetryableException> { sink.submit(report) }
        status = 400
        assertFailsWith<IllegalStateException> { sink.submit(report) }
        assertFailsWith<RetryableException> { WebhookSink("http://127.0.0.1:1/hook").submit(report) }
        Unit
    }
}
