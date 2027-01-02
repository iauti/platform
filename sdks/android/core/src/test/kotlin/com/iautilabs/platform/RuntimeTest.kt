package com.iautilabs.platform

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import java.util.concurrent.atomic.AtomicInteger
import kotlin.test.Test
import kotlin.test.assertContains
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse
import kotlin.test.assertIs
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

private const val NOW = 1_766_397_600_000L // 2025-12-22T10:00:00Z

private val MANIFEST = """
{
  "schemaVersion": 1, "app": "suitcase", "manifestVersion": 7,
  "platforms": { "android": { "minimum": "1.0.0", "latest": "1.5.0", "storeUrl": "https://play.google.com/store/apps/details?id=x" } },
  "rules": [ { "id": "kill-1.1.0", "when": { "version": { "eq": "1.1.0" } }, "outcome": "block" } ],
  "notices": [
    { "id": "n1", "text": { "en": { "title": "Hello" } } },
    { "id": "sticky", "dismissible": false, "text": { "en": { "title": "Stays" } } }
  ],
  "feedback": { "email": "optional", "maxLength": 20 },
  "review": { "moments": [ { "id": "done", "minSessions": 1 } ] }
}
""".trimIndent()

private fun info(version: String = "1.2.0") = AppInfo(platform = "android", version = version, build = 12, osVersion = "14", locale = "de-AT", installSource = "play")

private class RecordingSink(
    override val name: String,
    private val failures: MutableList<Throwable> = mutableListOf(),
    override val acceptsAttachments: Boolean = true,
) : FeedbackSink {
    val received = mutableListOf<FeedbackReport>()
    override suspend fun submit(report: FeedbackReport): SinkResult {
        received += report
        if (failures.isNotEmpty()) throw failures.removeAt(0)
        return SinkResult()
    }
}

private class Recorder {
    val events = mutableListOf<String>()
    val errors = mutableListOf<String>()
    val hooks = Hooks(
        onConfig = { events += "config:${it.origin}:${it.manifestVersion}" },
        onUpdateOutcome = { events += "update:${it.result.outcome.wire}" },
        onReportQueued = { events += "queued:$it" },
        onReportSent = { id, sink -> events += "sent:$id:$sink" },
        onReportFailed = { id, sink, permanent -> events += "failed:$id:$sink:$permanent" },
        onReviewMoment = { id, shown, reason -> events += "review:$id:$shown:${reason.wire}" },
        onError = { where, _ -> errors += where },
    )
}

class RuntimeTest {
    private var now = NOW
    private var ids = 0

    private fun builder(version: String = "1.2.0", storage: KeyValueStorage = MemoryStorage()) =
        IautiPlatform.builder("suitcase", info(version))
            .use(storage)
            .clock { now }
            .idGenerator { "id-${++ids}" }
            .autoRetry(false)
            .scope(CoroutineScope(SupervisorJob() + Dispatchers.Default))

    @Test
    fun startEvaluatesAndCachesTheManifest() = runBlocking {
        val storage = MemoryStorage()
        val rec = Recorder()
        val ops = builder(storage = storage).use(BundledConfig(MANIFEST)).use(rec.hooks).build()
        ops.start()
        assertEquals(Outcome.RECOMMENDED, ops.updates.state.value.outcome)
        assertEquals("1.5.0", ops.updates.state.value.target)
        assertEquals(listOf("n1", "sticky"), ops.notices.state.value.map { it.id })
        assertEquals(20, ops.feedback.config.value.maxLength)
        assertContains(rec.events, "config:NETWORK:7")
        assertNotNull(storage.get("platform.suitcase.manifest"))
        assertEquals(sha256Hex(storage.get("platform.suitcase.installId")!!), ops.installHash())

        // Next launch: the source is down, the cache carries the outcome.
        val rec2 = Recorder()
        val offline = builder(storage = storage).use(object : ConfigSource {
            override suspend fun load(info: AppInfo): String = throw java.io.IOException("offline")
        }).use(rec2.hooks).build()
        offline.start()
        assertEquals(Outcome.RECOMMENDED, offline.updates.state.value.outcome)
        assertContains(rec2.events, "config:CACHE:7")
        assertContains(rec2.errors, "config")
        assertEquals("2", storage.get("platform.suitcase.sessions"))
    }

    @Test
    fun startFailsOpenWithAThrowingSource() = runBlocking {
        val rec = Recorder()
        val ops = builder().use(object : ConfigSource {
            override suspend fun load(info: AppInfo): String = error("boom")
        }).use(rec.hooks).build()
        ops.start() // does not throw
        assertEquals(UpdateResult.NO_MANIFEST, ops.updates.state.value)
        assertTrue(ops.feedback.config.value.enabled)
        assertContains(rec.errors, "config")
    }

    @Test
    fun startFailsOpenWithASlowSource() = runBlocking {
        val rec = Recorder()
        val ops = builder().configTimeout(100).use(object : ConfigSource {
            override suspend fun load(info: AppInfo): String {
                delay(5_000)
                return MANIFEST
            }
        }).use(rec.hooks).build()
        val started = System.nanoTime()
        ops.start()
        val ms = (System.nanoTime() - started) / 1_000_000
        assertTrue(ms < 2_000, "start took $ms ms")
        assertEquals(UpdateReason.NO_MANIFEST, ops.updates.state.value.reason)
        assertContains(rec.errors, "config")
    }

    private fun killSwitch(version: Long) =
        """{"schemaVersion":1,"manifestVersion":$version,"rules":[{"id":"kill-$version","when":{"version":{"eq":"1.2.0"}},"outcome":"block"}]}"""

    @Test
    fun aManifestThatArrivesAfterTheBudgetIsAppliedInTheBackground() = runBlocking {
        val storage = MemoryStorage()
        builder(storage = storage).use(BundledConfig(MANIFEST)).build().start()
        val rec = Recorder()
        val ops = builder(storage = storage).configTimeout(100).use(object : ConfigSource {
            override suspend fun load(info: AppInfo): String {
                delay(400)
                return killSwitch(8)
            }
        }).use(rec.hooks).build()
        val started = System.nanoTime()
        ops.start()
        val ms = (System.nanoTime() - started) / 1_000_000
        assertTrue(ms < 400, "start took $ms ms")
        // start() returned at the budget with the cached manifest.
        assertEquals(7L, ops.manifest.value?.manifestVersion)
        assertEquals(Outcome.RECOMMENDED, ops.updates.state.value.outcome)
        assertTrue(ops.updates.settled.value)
        assertContains(rec.errors, "config")

        ops.awaitLateConfig()
        assertEquals(8L, ops.manifest.value?.manifestVersion)
        assertEquals(Outcome.BLOCK, ops.updates.state.value.outcome)
        assertEquals("kill-8", ops.updates.state.value.ruleId)
        assertContains(rec.events, "config:NETWORK:8")
        assertEquals(8L, Manifest.parse(storage.get("platform.suitcase.manifest")!!)?.manifestVersion)
    }

    @Test
    fun aLateManifestLosesToANewerLoad() = runBlocking {
        val calls = AtomicInteger(0)
        val ops = builder().configTimeout(100).use(object : ConfigSource {
            override suspend fun load(info: AppInfo): String =
                if (calls.incrementAndGet() == 1) killSwitch(8).also { delay(400) } else killSwitch(9)
        }).build()
        ops.start()
        assertNull(ops.manifest.value)
        ops.start() // on resume: the second fetch answers in time
        assertEquals(9L, ops.manifest.value?.manifestVersion)
        ops.awaitLateConfig()
        assertEquals(9L, ops.manifest.value?.manifestVersion, "the first, older fetch must not overwrite it")
    }

    @Test
    fun aLateFetchThatFailsKeepsTheCache() = runBlocking {
        val storage = MemoryStorage()
        builder(storage = storage).use(BundledConfig(MANIFEST)).build().start()
        val rec = Recorder()
        val ops = builder(storage = storage).configTimeout(50).use(object : ConfigSource {
            override suspend fun load(info: AppInfo): String {
                delay(200)
                throw java.io.IOException("reset")
            }
        }).use(rec.hooks).build()
        ops.start()
        ops.awaitLateConfig()
        assertEquals(7L, ops.manifest.value?.manifestVersion)
        assertEquals(2, rec.errors.count { it == "config" }, "the timeout and the late failure")
    }

    @Test
    fun startFailsOpenWithABlockingSource() = runBlocking {
        val ops = builder().configTimeout(100).use(object : ConfigSource {
            override suspend fun load(info: AppInfo): String {
                Thread.sleep(1_500) // ignores cancellation
                return MANIFEST
            }
        }).build()
        val started = System.nanoTime()
        ops.start()
        assertTrue((System.nanoTime() - started) / 1_000_000 < 1_000)
    }

    @Test
    fun rejectsAnInvalidManifestAndKeepsTheCache() = runBlocking {
        val storage = MemoryStorage()
        builder(storage = storage).use(BundledConfig(MANIFEST)).build().start()
        val rec = Recorder()
        val ops = builder(storage = storage).use(BundledConfig("""{"schemaVersion":2}""")).use(rec.hooks).build()
        ops.start()
        assertEquals(7L, ops.manifest.value?.manifestVersion)
        assertContains(rec.errors, "config")
    }

    @Test
    fun slowFactsAreSkipped() = runBlocking {
        val manifest = """{"schemaVersion":1,"rules":[{"id":"pro","when":{"facts":[{"fact":"plan","eq":"pro"}]},"outcome":"notice"}]}"""
        val ops = builder().factsTimeout(50).use(BundledConfig(manifest))
            .facts { delay(2_000); factsOf("plan" to "pro") }
            .build()
        ops.start()
        assertEquals(Outcome.NONE, ops.updates.state.value.outcome)

        val fast = builder().use(BundledConfig(manifest)).facts { factsOf("plan" to "pro") }.build()
        fast.start()
        assertEquals("pro", fast.updates.state.value.ruleId)
    }

    @Test
    fun storeVersionHoldsBackTheNudge() = runBlocking {
        val ops = builder().use(BundledConfig(MANIFEST)).use(object : StoreVersionSource {
            override suspend fun latestVersion(info: AppInfo) = "1.4.0"
        }).build()
        ops.start()
        assertEquals(UpdateReason.STORE_NOT_READY, ops.updates.state.value.reason)
    }

    @Test
    fun aDueUpdateIsNeverPublishedBeforeTheStoreAnswers() = runBlocking {
        val manifest = """{ "schemaVersion": 1, "platforms": { "android": { "minimum": "1.5.0" } } }"""
        val storage = MemoryStorage()
        builder(storage = storage).use(BundledConfig(manifest)).build().start() // cached for the next launch
        var live = "1.4.0"
        val recorder = Recorder()
        val ops = builder(storage = storage).use(BundledConfig(manifest)).use(object : StoreVersionSource {
            override suspend fun latestVersion(info: AppInfo) = live
        }).use(Plugin(name = "recorder", hooks = recorder.hooks)).build()
        ops.start()
        ops.start() // back in the foreground
        assertFalse("update:required" in recorder.events, recorder.events.toString())
        assertEquals(UpdateReason.STORE_NOT_READY, ops.updates.state.value.reason)
        live = "1.5.0"
        ops.start()
        assertEquals(Outcome.REQUIRED, ops.updates.state.value.outcome)
    }

    @Test
    fun dismissRecommendedPersistsPerTarget() = runBlocking {
        val storage = MemoryStorage()
        val ops = builder(storage = storage).use(BundledConfig(MANIFEST)).build()
        ops.start()
        ops.updates.dismiss()
        assertEquals(UpdateReason.DISMISSED, ops.updates.state.value.reason)
        assertEquals(Outcome.NONE, ops.updates.state.value.outcome)

        val again = builder(storage = storage).use(BundledConfig(MANIFEST)).build()
        again.start()
        assertEquals(UpdateReason.DISMISSED, again.updates.state.value.reason)

        val newer = builder(storage = storage).use(BundledConfig(MANIFEST.replace("\"latest\": \"1.5.0\"", "\"latest\": \"1.6.0\""))).build()
        newer.start()
        assertEquals(Outcome.RECOMMENDED, newer.updates.state.value.outcome)
    }

    @Test
    fun dismissalsAreKeptPerPromptAndNewTextPromptsAgain() = runBlocking {
        val storage = MemoryStorage()
        val b = MANIFEST.replace("\"latest\": \"1.5.0\"", "\"latest\": \"1.6.0\"")
        val a = builder(storage = storage).use(BundledConfig(MANIFEST)).build()
        a.start()
        val first = a.updates.promptKey
        a.updates.dismiss() // A
        val second = builder(storage = storage).use(BundledConfig(b)).build()
        second.start()
        assertEquals(Outcome.RECOMMENDED, second.updates.state.value.outcome)
        second.updates.dismiss() // B
        val backToA = builder(storage = storage).use(BundledConfig(MANIFEST)).build()
        backToA.start()
        assertEquals(first, backToA.updates.promptKey)
        assertEquals(UpdateReason.DISMISSED, backToA.updates.state.value.reason) // B did not revive A

        val withText = MANIFEST.replace("\"latest\": \"1.5.0\"", "\"latest\": \"1.5.0\", \"message\": { \"en\": { \"title\": \"New\" } }")
        val newText = builder(storage = storage).use(BundledConfig(withText)).build()
        newText.start()
        assertEquals(Outcome.RECOMMENDED, newText.updates.state.value.outcome)
        assertEquals("1.5.0", newText.updates.state.value.target)
    }

    @Test
    fun settledOnlyAfterTheFirstConfigLoad() = runBlocking {
        val gate = kotlinx.coroutines.CompletableDeferred<Unit>()
        val ops = builder().use(object : ConfigSource {
            override suspend fun load(info: AppInfo): String? {
                gate.await()
                return MANIFEST
            }
        }).build()
        assertEquals(false, ops.updates.settled.value)
        val job = launch { ops.start() }
        kotlinx.coroutines.yield()
        assertEquals(false, ops.updates.settled.value)
        gate.complete(Unit)
        job.join()
        assertEquals(true, ops.updates.settled.value)
        assertEquals(Outcome.RECOMMENDED, ops.updates.state.value.outcome)
    }

    @Test
    fun blockCannotBeDismissed() = runBlocking {
        val ops = builder(version = "1.1.0").use(BundledConfig(MANIFEST)).build()
        ops.start()
        ops.updates.dismiss()
        assertEquals(Outcome.BLOCK, ops.updates.state.value.outcome)
    }

    @Test
    fun noticeDismissalIsPersistedAndRespectsDismissible() = runBlocking {
        val storage = MemoryStorage()
        val ops = builder(storage = storage).use(BundledConfig(MANIFEST)).build()
        ops.start()
        ops.notices.dismiss("n1")
        ops.notices.dismiss("sticky")
        assertEquals(listOf("sticky"), ops.notices.state.value.map { it.id })
        val again = builder(storage = storage).use(BundledConfig(MANIFEST)).build()
        again.start()
        assertEquals(listOf("sticky"), again.notices.state.value.map { it.id })
    }

    @Test
    fun pluginPrecedence() = runBlocking {
        val first = BundledConfig("""{"schemaVersion":1,"manifestVersion":1}""")
        val second = BundledConfig("""{"schemaVersion":1,"manifestVersion":2}""")
        val a = RecordingSink("a")
        val b = RecordingSink("b")
        val ops = builder()
            .use(Plugin(name = "one", configSource = first, feedbackSinks = listOf(a)))
            .use(Plugin(name = "two", configSource = second, feedbackSinks = listOf(b)))
            .build()
        ops.start()
        assertEquals(2L, ops.manifest.value?.manifestVersion) // last config source wins
        val result = ops.feedback.submit(FeedbackDraft("hello"))
        assertEquals(SubmitResult.Queued("id-2", sent = true), result)
        assertEquals(1, a.received.size) // sinks accumulate
        assertEquals(1, b.received.size)
    }

    @Test
    fun refusesANewerPluginApi() {
        val error = assertFailsWith<IllegalArgumentException> {
            IautiPlatform.builder("suitcase", info()).use(Plugin(name = "future", apiVersion = 2))
        }
        assertContains(error.message!!, "future")
        IautiPlatform.builder("suitcase", info()).use(Plugin(name = "current", apiVersion = 1)) // accepted
    }

    @Test
    fun validatesDrafts() = runBlocking {
        val sink = RecordingSink("primary")
        val ops = builder().use(BundledConfig(MANIFEST)).use(sink).build()
        ops.start()
        assertEquals(SubmitResult.Invalid(FeedbackError.EMPTY), ops.feedback.submit(FeedbackDraft("   ")))
        assertEquals(SubmitResult.Invalid(FeedbackError.TOO_LONG), ops.feedback.submit(FeedbackDraft("x".repeat(21))))
        assertEquals(SubmitResult.Invalid(FeedbackError.INVALID_EMAIL), ops.feedback.submit(FeedbackDraft("hi", email = "nope")))

        val required = builder().use(BundledConfig(MANIFEST.replace("\"email\": \"optional\"", "\"email\": \"required\""))).use(sink).build()
        required.start()
        assertEquals(SubmitResult.Invalid(FeedbackError.EMAIL_REQUIRED), required.feedback.submit(FeedbackDraft("hi")))
        assertIs<SubmitResult.Queued>(required.feedback.submit(FeedbackDraft("hi", email = "a@b.co")))

        val noSink = builder().build()
        assertEquals(SubmitResult.Invalid(FeedbackError.NO_SINK), noSink.feedback.submit(FeedbackDraft("hi")))
    }

    @Test
    fun previewShowsEverythingThatWillBeSent() = runBlocking {
        val sink = RecordingSink("primary")
        val ops = builder(version = "1.1.0").use(BundledConfig(MANIFEST)).use(sink)
            .reportContext { mapOf("sentry.event" to "abc123") }
            .build()
        ops.start()
        ops.feedback.setContext("screen", "export")
        val report = ops.feedback.preview(FeedbackDraft("  Export is broken ", kind = "bug", email = "me@example.com"))
        assertEquals("Export is broken", report.message)
        assertEquals(mapOf("screen" to "export", "sentry.event" to "abc123"), report.context)
        assertEquals(ReportApp("suitcase", "android", "1.1.0", 12, "14", "de-AT", "play"), report.app)
        assertEquals(ReportUpdate("kill-1.1.0", Outcome.BLOCK, 7), report.update)
        assertEquals("2025-12-22T10:00:00Z", report.createdAt)
        assertEquals(report, FeedbackReport.fromJson(report.toJson()))

        assertIs<SubmitResult.Queued>(ops.feedback.submit(report))
        assertEquals(report, sink.received.single()) // exactly what was previewed
    }

    @Test
    fun queueRetriesWithBackoffAndKeepsTheIdempotencyKey() = runBlocking {
        val storage = MemoryStorage()
        val rec = Recorder()
        val sink = RecordingSink("primary", mutableListOf(RetryableException("offline"), RetryableException("offline")))
        val ops = builder(storage = storage).use(sink).use(rec.hooks).build()
        val result = ops.feedback.submit(FeedbackDraft("hi"))
        assertEquals(SubmitResult.Queued("id-1", sent = false), result)
        assertEquals(1, ops.feedback.pending.value)

        assertEquals(1, ops.feedback.flush()) // not due yet: nothing tried
        assertEquals(1, sink.received.size)

        now += 30_000 // first backoff
        ops.feedback.flush()
        assertEquals(2, sink.received.size)

        // A new process picks the persisted queue up.
        now += 60_000
        val sink2 = RecordingSink("primary")
        val restarted = builder(storage = storage).use(sink2).use(rec.hooks).build()
        assertEquals(0, restarted.feedback.flush())
        assertEquals(listOf("id-1"), (sink.received + sink2.received).map { it.id }.distinct())
        assertEquals(0, restarted.feedback.pending.value)
        assertContains(rec.events, "failed:id-1:primary:false")
        assertContains(rec.events, "sent:id-1:primary")
        assertEquals(null, storage.get("platform.suitcase.queue"))
    }

    @Test
    fun permanentFailureDropsTheSinkAndMirrorsAreBestEffort() = runBlocking {
        val rec = Recorder()
        val primary = RecordingSink("primary")
        val mirror = RecordingSink("mirror", mutableListOf(IllegalStateException("400")), acceptsAttachments = false)
        val ops = builder().use(primary).use(mirror).use(rec.hooks).build()
        val shot = Attachment("screen.jpg", "image/jpeg", data = "AAAA", bytes = 3)
        val result = ops.feedback.submit(FeedbackDraft("hi", attachments = listOf(shot)))
        assertEquals(SubmitResult.Queued("id-1", sent = true), result)
        assertEquals(listOf(shot), primary.received.single().attachments)
        assertEquals(emptyList(), mirror.received.single().attachments) // sink without attachments
        assertContains(rec.events, "failed:id-1:mirror:true")
        assertEquals(0, ops.feedback.pending.value)
        assertEquals(0, ops.feedback.flush())
    }

    @Test
    fun givesUpAfterMaxAttempts() = runBlocking {
        val rec = Recorder()
        val failures = MutableList<Throwable>(MAX_ATTEMPTS) { RetryableException() }
        val sink = RecordingSink("primary", failures)
        val ops = builder().use(sink).use(rec.hooks).build()
        ops.feedback.submit(FeedbackDraft("hi"))
        repeat(MAX_ATTEMPTS) {
            now += 3_600_000
            ops.feedback.flush()
        }
        assertEquals(MAX_ATTEMPTS, sink.received.size)
        assertContains(rec.events, "failed:id-1:primary:true")
        assertEquals(0, ops.feedback.pending.value)
    }

    @Test
    fun reviewMomentRecordsPromptsAndWaitsForUpdates() = runBlocking {
        val shown = AtomicInteger()
        val presenter = object : ReviewPresenter {
            override suspend fun requestReview() {
                shown.incrementAndGet()
            }
        }
        val storage = MemoryStorage()
        val ops = builder(storage = storage).use(BundledConfig(MANIFEST)).use(presenter).build()
        ops.start()
        assertEquals(IautiPlatform.ReviewMomentResult(true, ReviewReason.OK), ops.review.moment("done"))
        assertEquals(IautiPlatform.ReviewMomentResult(false, ReviewReason.ONCE_PER_VERSION), ops.review.moment("done"))
        assertEquals(1, shown.get())
        assertNotNull(storage.get("platform.suitcase.reviewPrompts"))

        val blocked = builder(version = "1.1.0").use(BundledConfig(MANIFEST)).use(presenter).build()
        blocked.start()
        assertEquals(ReviewReason.UPDATE_PENDING, blocked.review.moment("done").reason)

        val noPresenter = builder().use(BundledConfig(MANIFEST)).build()
        noPresenter.start()
        assertEquals(ReviewReason.NO_PRESENTER, noPresenter.review.moment("done").reason)
    }

    @Test
    fun throwingHooksDoNotBreakTheRuntime() = runBlocking {
        val errors = mutableListOf<String>()
        val ops = builder().use(BundledConfig(MANIFEST))
            .use(Hooks(onUpdateOutcome = { error("bad hook") }, onError = { where, _ -> errors += where }))
            .build()
        ops.start()
        assertEquals(Outcome.RECOMMENDED, ops.updates.state.value.outcome)
        assertContains(errors, "hook")
        assertFalse(errors.contains("start"))
    }

    private class RecordingPresence : PresenceSink {
        override val name = "presence"
        val snapshots = java.util.Collections.synchronizedList(mutableListOf<PresenceSnapshot>())
        override suspend fun report(snapshot: PresenceSnapshot) {
            snapshots += snapshot
        }
    }

    @Test
    fun startChecksInOnceAndRepeatsOnlyWhenSomethingChanged() = runBlocking {
        val storage = MemoryStorage()
        val presence = RecordingPresence()
        val ops = builder(storage = storage).use(BundledConfig(MANIFEST)).use(presence).build()
        ops.start()
        ops.awaitBackgroundCheckIn()
        assertEquals(1, presence.snapshots.size)
        val first = presence.snapshots[0]
        assertEquals("recommended", first.update?.outcome)
        assertEquals("1.5.0", first.update?.target)
        assertEquals("1.2.0", first.app.version)
        assertEquals(1, first.sessions)
        assertEquals(storage.get("platform.suitcase.installId"), first.installId)

        ops.updates.check()
        ops.awaitBackgroundCheckIn()
        assertFalse(ops.checkIn())
        assertEquals(1, presence.snapshots.size)

        now += 12 * 60 * 60 * 1000L
        assertTrue(ops.checkIn())
        assertEquals(2, presence.snapshots.size)
    }

    @Test
    fun identifyMergesTraitsForcesACheckInAndSurvivesARelaunch() = runBlocking {
        val storage = MemoryStorage()
        val presence = RecordingPresence()
        val ops = builder(storage = storage).use(presence).build()
        ops.identify(userId = "early") // before start: stored, sent with the first check-in
        ops.start()
        ops.awaitBackgroundCheckIn()
        assertEquals("early", presence.snapshots.single().identity?.userId)
        assertNull(presence.snapshots.single().update, "no manifest, no update decision")

        ops.identify(userId = "u_42", traits = mapOf("plan" to "pro"))
        ops.identify(traits = mapOf("seats" to 3), pushToken = "fcm")
        val identity = presence.snapshots.last().identity!!
        assertEquals(3, presence.snapshots.size)
        assertEquals("u_42", identity.userId)
        assertEquals("fcm", identity.pushToken)
        assertEquals(mapOf("plan" to "pro", "seats" to 3), identity.traits)

        val relaunched = builder(storage = storage).use(presence).build()
        assertEquals("u_42", relaunched.identity()?.userId)
        assertEquals(3L, relaunched.identity()?.traits?.get("seats"))
        relaunched.start()
        relaunched.awaitBackgroundCheckIn()
        relaunched.resetIdentity()
        assertNull(presence.snapshots.last().identity)
        assertNull(storage.get("platform.suitcase.identity"))
    }

    @Test
    fun failedCheckInIsNotRecordedAsSent() = runBlocking {
        var fail = true
        val sent = mutableListOf<PresenceSnapshot>()
        val ops = builder().use(object : PresenceSink {
            override val name = "flaky"
            override suspend fun report(snapshot: PresenceSnapshot) {
                if (fail) throw java.io.IOException("offline")
                sent += snapshot
            }
        }).build()
        ops.start()
        ops.awaitBackgroundCheckIn()
        assertFalse(ops.checkIn())
        fail = false
        assertTrue(ops.checkIn())
        assertEquals(1, sent.size)
    }

    @Test
    fun sinksGetTheInstallIdAndTheThreadToken() = runBlocking {
        val metas = mutableListOf<SinkMeta>()
        val storage = MemoryStorage()
        val ops = builder(storage = storage).use(object : FeedbackSink {
            override val name = "meta"
            override val acceptsAttachments = true
            override suspend fun submit(report: FeedbackReport) = SinkResult()
            override suspend fun submit(report: FeedbackReport, meta: SinkMeta): SinkResult {
                metas += meta
                return SinkResult(threadToken = "t-1")
            }
        }).build()
        ops.start()
        val result = ops.feedback.submit(FeedbackDraft("hello"))
        assertEquals(SubmitResult.Queued(result.let { (it as SubmitResult.Queued).reportId }, sent = true, threadToken = "t-1"), result)
        assertEquals(listOf(SinkMeta(storage.get("platform.suitcase.installId"))), metas)
    }
}
