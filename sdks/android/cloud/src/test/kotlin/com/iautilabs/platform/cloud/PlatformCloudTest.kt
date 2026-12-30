package com.iautilabs.platform.cloud

import com.iautilabs.platform.AppInfo
import com.iautilabs.platform.Attachment
import com.iautilabs.platform.FeedbackDraft
import com.iautilabs.platform.IautiPlatform
import com.iautilabs.platform.MemoryStorage
import com.iautilabs.platform.Outcome
import com.iautilabs.platform.RetryableException
import com.iautilabs.platform.SubmitResult
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.io.IOException
import java.util.Collections
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertIs
import kotlin.test.assertNull
import kotlin.test.assertTrue

private const val KEY = "ipk_0123456789abcdef0123456789abcdef0123"
private const val MANIFEST = """{"schemaVersion":1,"app":"suitcase","manifestVersion":3,
 "platforms":{"android":{"minimum":"1.0.0","latest":"1.5.0","storeUrl":"https://play.google.com/store/apps/details?id=x"}}}"""
private val INFO = AppInfo(platform = "android", version = "1.2.0", build = 12, osVersion = "15", locale = "de-AT", region = "at", installSource = "play")

/** Answers from per-route scripts ("GET /v1/manifest"); the last reply repeats. Records requests. */
private class FakeTransport : HttpTransport {
    class Reply(val status: Int, val body: String = "", val headers: Map<String, String> = emptyMap(), val error: IOException? = null)

    private val scripts = mutableMapOf<String, MutableList<Reply>>()
    val requests: MutableList<HttpRequest> = Collections.synchronizedList(mutableListOf())

    fun on(route: String, vararg replies: Reply) {
        scripts.getOrPut(route) { mutableListOf() } += replies
    }

    private fun route(r: HttpRequest) = "${r.method} ${r.url.substringAfter("/platform-api")}"

    override suspend fun send(request: HttpRequest): HttpResponse {
        requests += request
        val reply = synchronized(scripts) {
            val list = scripts[route(request)] ?: return HttpResponse(404, body = """{"error":"no such route"}""".toByteArray())
            if (list.size > 1) list.removeAt(0) else list[0]
        }
        reply.error?.let { throw it }
        return HttpResponse(reply.status, reply.headers.mapKeys { it.key.lowercase() }, reply.body.toByteArray())
    }

    fun sent(route: String) = synchronized(requests) { requests.filter { route(it) == route } }
}

private fun json(r: HttpRequest): JsonObject = Json.parseToJsonElement(r.bodyText()!!).jsonObject

class PlatformCloudTest {
    private var now = 1_800_000_000_000L

    private fun platform(t: FakeTransport, storage: MemoryStorage = MemoryStorage(), presence: Boolean = true) =
        IautiPlatform.builder("suitcase", INFO)
            .use(storage)
            .use(PlatformCloud(KEY, presence = presence, storage = storage, transport = t))
            .clock { now }
            .autoRetry(false)
            .scope(CoroutineScope(SupervisorJob() + Dispatchers.Default))
            .build()

    private suspend fun IautiPlatform.started() = apply {
        start()
        awaitBackgroundCheckIn()
    }

    @Test
    fun defaultHostIsTheCustomDomain() {
        assertEquals("https://api.iautilabs.com/functions/v1/platform-api", PlatformCloud.DEFAULT_HOST)
        assertEquals(PlatformCloud.DEFAULT_HOST, PlatformCloud(KEY).host)
    }

    @Test
    fun manifestSendsTheKeyAndRevalidatesWithTheETag() = runBlocking {
        val t = FakeTransport()
        t.on("GET /v1/manifest", FakeTransport.Reply(200, MANIFEST, mapOf("ETag" to "\"r3\"")), FakeTransport.Reply(304))
        val cloud = PlatformCloud(KEY, storage = MemoryStorage(), transport = t)
        val first = cloud.configSource.load(INFO)
        val second = cloud.configSource.load(INFO)
        val requests = t.sent("GET /v1/manifest")
        assertEquals("${PlatformCloud.DEFAULT_HOST}/v1/manifest", requests[0].url)
        assertEquals(KEY, requests[0].header("x-platform-key"))
        assertEquals("application/json", requests[0].header("accept"))
        assertNull(requests[0].header("if-none-match"))
        assertEquals("\"r3\"", requests[1].header("If-None-Match"))
        assertEquals(MANIFEST, first)
        assertEquals(first, second, "304 hands back the manifest it revalidated")
    }

    @Test
    fun etagSurvivesARelaunch() = runBlocking {
        val storage = MemoryStorage()
        val t = FakeTransport()
        t.on("GET /v1/manifest", FakeTransport.Reply(200, MANIFEST, mapOf("etag" to "W/\"r3\"")), FakeTransport.Reply(304))
        PlatformCloud(KEY, storage = storage, transport = t).configSource.load(INFO)
        val body = PlatformCloud(KEY, storage = storage, transport = t).configSource.load(INFO)
        assertEquals("W/\"r3\"", t.sent("GET /v1/manifest").last().header("If-None-Match"))
        assertEquals(MANIFEST, body)
    }

    @Test
    fun selfHostedHost() = runBlocking {
        val t = FakeTransport()
        t.on("GET /v1/manifest", FakeTransport.Reply(200, MANIFEST))
        PlatformCloud(KEY, host = "https://ops.example.com/functions/v1/platform-api/", transport = t).configSource.load(INFO)
        assertEquals("https://ops.example.com/functions/v1/platform-api/v1/manifest", t.requests.single().url)
    }

    @Test
    fun errorsAreRetryableOrFinal() = runBlocking {
        val t = FakeTransport()
        t.on(
            "GET /v1/manifest",
            FakeTransport.Reply(503),
            FakeTransport.Reply(401, """{"error":"unknown key"}"""),
            FakeTransport.Reply(0, error = IOException("offline")),
        )
        val cloud = PlatformCloud(KEY, transport = t)
        assertFailsWith<RetryableException> { cloud.configSource.load(INFO) }
        assertEquals(401, assertFailsWith<CloudRejectedException> { cloud.configSource.load(INFO) }.status)
        assertFailsWith<RetryableException> { cloud.configSource.load(INFO) }
        Unit
    }

    @Test
    fun offlineStartKeepsTheCachedManifest() = runBlocking {
        val storage = MemoryStorage()
        val online = FakeTransport()
        online.on("GET /v1/manifest", FakeTransport.Reply(200, MANIFEST, mapOf("ETag" to "\"r3\"")))
        online.on("POST /v1/check-in", FakeTransport.Reply(204))
        platform(online, storage).started()

        val offline = FakeTransport()
        offline.on("GET /v1/manifest", FakeTransport.Reply(0, error = IOException("offline")))
        offline.on("POST /v1/check-in", FakeTransport.Reply(0, error = IOException("offline")))
        val ops = platform(offline, storage).started()
        assertEquals(3L, ops.manifest.value?.manifestVersion)
        assertEquals(Outcome.RECOMMENDED, ops.updates.state.value.outcome)
    }

    @Test
    fun reportCarriesTheInstallIdBesideIt() = runBlocking {
        val storage = MemoryStorage()
        val t = FakeTransport()
        t.on("GET /v1/manifest", FakeTransport.Reply(200, MANIFEST))
        t.on("POST /v1/check-in", FakeTransport.Reply(204))
        t.on("POST /v1/reports", FakeTransport.Reply(201, """{"threadToken":"abc123"}"""))
        val ops = platform(t, storage).started()

        val result = ops.feedback.submit(
            FeedbackDraft(
                message = "Dark mode please",
                kind = "idea",
                email = "me@example.com",
                attachments = listOf(Attachment("screen.jpg", "image/jpeg", data = "AAEC", bytes = 3)),
            ),
        )
        assertIs<SubmitResult.Queued>(result)
        assertTrue(result.sent)
        assertEquals("abc123", result.threadToken)

        val request = t.sent("POST /v1/reports").single()
        assertEquals("application/json; charset=utf-8", request.header("content-type"))
        val body = json(request)
        assertEquals(storage.get("platform.suitcase.installId"), body.getValue("installId").jsonPrimitive.content)
        val report = body.getValue("report").jsonObject
        assertNull(report["installId"], "the previewed report does not carry the install id")
        assertEquals(result.reportId, report.getValue("id").jsonPrimitive.content)
        assertEquals("idea", report.getValue("kind").jsonPrimitive.content)
        assertEquals("me@example.com", report.getValue("email").jsonPrimitive.content)
        assertEquals("recommended", report.getValue("update").jsonObject.getValue("outcome").jsonPrimitive.content)
        val attachment = report.getValue("attachments").jsonArray.single().jsonObject
        assertEquals("AAEC", attachment.getValue("data").jsonPrimitive.content)
        assertEquals(3, attachment.getValue("bytes").jsonPrimitive.int)
    }

    @Test
    fun reportIsQueuedOn5xxAndSentLaterWithTheSameId() = runBlocking {
        val t = FakeTransport()
        t.on("POST /v1/check-in", FakeTransport.Reply(204))
        t.on("POST /v1/reports", FakeTransport.Reply(503), FakeTransport.Reply(201, """{"threadToken":"t1"}"""))
        val ops = platform(t).started()
        val first = ops.feedback.submit(FeedbackDraft("Crash on export"))
        assertIs<SubmitResult.Queued>(first)
        assertEquals(false, first.sent)
        assertEquals(1, ops.feedback.pending.value)

        now += 31_000
        assertEquals(0, ops.feedback.flush())
        val ids = t.sent("POST /v1/reports").map { json(it).getValue("report").jsonObject.getValue("id").jsonPrimitive.content }
        assertEquals(listOf(first.reportId, first.reportId), ids)
    }

    @Test
    fun rejectedReportIsNotRetried() = runBlocking {
        val t = FakeTransport()
        t.on("POST /v1/check-in", FakeTransport.Reply(204))
        t.on("POST /v1/reports", FakeTransport.Reply(400, """{"error":"report.message"}"""))
        val ops = platform(t).started()
        ops.feedback.submit(FeedbackDraft("x"))
        now += 3_600_000
        ops.feedback.flush()
        assertEquals(1, t.sent("POST /v1/reports").size)
        assertEquals(0, ops.feedback.pending.value)
    }

    @Test
    fun startChecksInOnceWithTheFinalDecision() = runBlocking {
        val storage = MemoryStorage()
        val t = FakeTransport()
        t.on("GET /v1/manifest", FakeTransport.Reply(200, MANIFEST, mapOf("ETag" to "\"r3\"")), FakeTransport.Reply(304))
        t.on("POST /v1/check-in", FakeTransport.Reply(204))
        val ops = platform(t, storage).started()
        ops.updates.check()
        ops.awaitBackgroundCheckIn()
        ops.start() // app came back to the foreground
        ops.awaitBackgroundCheckIn()

        val sent = t.sent("POST /v1/check-in")
        assertEquals(1, sent.size)
        val body = json(sent[0])
        assertEquals(storage.get("platform.suitcase.installId"), body.getValue("installId").jsonPrimitive.content)
        val app = body.getValue("app").jsonObject
        assertEquals("suitcase", app.getValue("id").jsonPrimitive.content)
        assertEquals(12, app.getValue("build").jsonPrimitive.int)
        assertEquals("AT", app.getValue("region").jsonPrimitive.content)
        assertEquals("play", app.getValue("installSource").jsonPrimitive.content)
        assertEquals("recommended", body.getValue("update").jsonObject.getValue("outcome").jsonPrimitive.content)
        assertEquals("2027-01-15T08:00:00Z", body.getValue("firstSeenAt").jsonPrimitive.content)
        assertNull(body["identity"])

        now += 12 * 60 * 60 * 1000L
        ops.start()
        ops.awaitBackgroundCheckIn()
        assertEquals(2, t.sent("POST /v1/check-in").size, "again once the interval passed")
    }

    @Test
    fun newDecisionChecksInAgain() = runBlocking {
        val t = FakeTransport()
        val newer = MANIFEST.replace("\"minimum\":\"1.0.0\"", "\"minimum\":\"1.3.0\"")
        t.on("GET /v1/manifest", FakeTransport.Reply(200, MANIFEST), FakeTransport.Reply(200, newer))
        t.on("POST /v1/check-in", FakeTransport.Reply(204))
        val ops = platform(t).started()
        ops.start()
        ops.awaitBackgroundCheckIn()
        val outcomes = t.sent("POST /v1/check-in").map {
            json(it).getValue("update").jsonObject.getValue("outcome").jsonPrimitive.content
        }
        assertEquals(listOf("recommended", "required"), outcomes)
    }

    @Test
    fun identifyForcesACheckIn() = runBlocking {
        val t = FakeTransport()
        t.on("POST /v1/check-in", FakeTransport.Reply(204))
        val ops = platform(t).started()
        ops.identify(userId = "u_42", traits = mapOf("plan" to "pro", "seats" to 3, "beta" to true), pushToken = "fcm")
        val identity = json(t.sent("POST /v1/check-in").last()).getValue("identity").jsonObject
        assertEquals("u_42", identity.getValue("userId").jsonPrimitive.content)
        assertEquals("fcm", identity.getValue("pushToken").jsonPrimitive.content)
        val traits = identity.getValue("traits").jsonObject
        assertEquals(JsonPrimitive("pro"), traits["plan"])
        assertEquals(JsonPrimitive(3), traits["seats"])
        assertEquals(JsonPrimitive(true), traits["beta"])
        ops.resetIdentity()
        assertNull(json(t.sent("POST /v1/check-in").last())["identity"])
        assertEquals(3, t.sent("POST /v1/check-in").size)
    }

    @Test
    fun presenceOffSendsNoCheckIns() = runBlocking {
        val t = FakeTransport()
        t.on("GET /v1/manifest", FakeTransport.Reply(200, MANIFEST))
        val ops = platform(t, presence = false).started()
        ops.identify(userId = "u")
        assertTrue(t.sent("POST /v1/check-in").isEmpty())
        assertEquals(3L, ops.manifest.value?.manifestVersion)
    }

    @Test
    fun threads() = runBlocking {
        val t = FakeTransport()
        t.on(
            "GET /v1/threads/abc123",
            FakeTransport.Reply(
                200,
                """[{"id":"m1","from":"user","body":"Crash","at":"2026-12-22T10:00:00.000Z"},{"id":"m2","from":"team","body":"Fixed in 1.2","at":"2026-12-22T11:00:00.000Z"}]""",
            ),
        )
        t.on("GET /v1/threads/unknown", FakeTransport.Reply(404, """{"error":"not found"}"""))
        t.on("POST /v1/threads/abc123", FakeTransport.Reply(204))
        val cloud = PlatformCloud(KEY, transport = t)
        val messages = cloud.messages("abc123")
        assertEquals(listOf(false, true), messages.map { it.fromTeam })
        assertEquals("Fixed in 1.2", messages[1].body)
        assertTrue(cloud.messages("unknown").isEmpty())
        cloud.reply("abc123", "  Thanks!  ")
        assertEquals("Thanks!", json(t.sent("POST /v1/threads/abc123").single()).getValue("body").jsonPrimitive.content)
    }
}
