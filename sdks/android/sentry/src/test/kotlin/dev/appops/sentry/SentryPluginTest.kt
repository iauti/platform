package dev.appops.sentry

import dev.appops.AppInfo
import dev.appops.AppOps
import dev.appops.BundledConfig
import dev.appops.FeedbackDraft
import dev.appops.FeedbackReport
import dev.appops.FeedbackSink
import dev.appops.SinkResult
import dev.appops.SubmitResult
import kotlinx.coroutines.runBlocking
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertIs

class SentryPluginTest {
    private val manifest = """
        {"schemaVersion":1,"manifestVersion":9,
         "platforms":{"android":{"latest":"2.0.0"}},
         "rules":[{"id":"kill-1.0","when":{"version":{"eq":"1.0.0"}},"outcome":"block"}]}
    """.trimIndent()

    private class Primary : FeedbackSink {
        val reports = mutableListOf<FeedbackReport>()
        override val name = "primary"
        override val acceptsAttachments = true
        override suspend fun submit(report: FeedbackReport): SinkResult {
            reports += report
            return SinkResult()
        }
    }

    @Test
    fun tagsUpdateOutcomes() = runBlocking {
        val tags = linkedMapOf<String, String>()
        val ops = AppOps.builder("suitcase", AppInfo(version = "1.0.0")).autoRetry(false)
            .use(BundledConfig(manifest))
            .use(sentryPlugin(setTag = { k, v -> tags[k] = v }, lastEventId = { null }))
            .build()
        ops.start()
        assertEquals(mapOf("appops.outcome" to "block", "appops.rule" to "kill-1.0", "appops.manifest" to "9"), tags)
    }

    @Test
    fun addsTheLastEventAndMirrorsReports() = runBlocking {
        val captured = mutableListOf<Triple<String, String?, Map<String, String>>>()
        val primary = Primary()
        val ops = AppOps.builder("suitcase", AppInfo(version = "1.5.0")).autoRetry(false)
            .use(primary)
            .use(sentryPlugin(
                setTag = { _, _ -> },
                lastEventId = { "a1b2" },
                captureFeedback = { message, email, context -> captured += Triple(message, email, context) },
            ))
            .build()
        val preview = ops.feedback.preview(FeedbackDraft("It crashed", email = "me@example.com"))
        assertEquals("a1b2", preview.context["sentry.event"])
        val result = ops.feedback.submit(preview)
        assertIs<SubmitResult.Queued>(result)
        assertEquals(preview, primary.reports.single())
        val (message, email, context) = captured.single()
        assertEquals("It crashed", message)
        assertEquals("me@example.com", email)
        assertEquals(preview.id, context["appops.report"])
        assertEquals("a1b2", context["sentry.event"])
    }

    @Test
    fun noEventMeansNoContextEntry() = runBlocking {
        val ops = AppOps.builder("suitcase", AppInfo(version = "1.5.0")).autoRetry(false)
            .use(Primary())
            .use(sentryPlugin(setTag = { _, _ -> }, lastEventId = { null }))
            .build()
        assertEquals(emptyMap(), ops.feedback.preview(FeedbackDraft("hi")).context)
    }
}
