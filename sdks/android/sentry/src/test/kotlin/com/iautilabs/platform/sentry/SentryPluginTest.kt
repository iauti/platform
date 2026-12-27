package com.iautilabs.platform.sentry

import com.iautilabs.platform.AppInfo
import com.iautilabs.platform.IautiPlatform
import com.iautilabs.platform.BundledConfig
import com.iautilabs.platform.CapturedError
import com.iautilabs.platform.FeedbackDraft
import com.iautilabs.platform.FeedbackReport
import com.iautilabs.platform.FeedbackSink
import com.iautilabs.platform.SinkResult
import com.iautilabs.platform.SubmitResult
import kotlinx.coroutines.runBlocking
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertIs
import kotlin.test.assertNull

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
        val ops = IautiPlatform.builder("suitcase", AppInfo(version = "1.0.0")).autoRetry(false)
            .use(BundledConfig(manifest))
            .use(sentryPlugin(setTag = { k, v -> tags[k] = v }, lastEventId = { null }))
            .build()
        ops.start()
        assertEquals(mapOf("platform.outcome" to "block", "platform.rule" to "kill-1.0", "platform.manifest" to "9"), tags)
    }

    @Test
    fun addsTheLastEventAndMirrorsReports() = runBlocking {
        val captured = mutableListOf<Triple<String, String?, Map<String, String>>>()
        val primary = Primary()
        val ops = IautiPlatform.builder("suitcase", AppInfo(version = "1.5.0")).autoRetry(false)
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
        assertEquals(preview.id, context["platform.report"])
        assertEquals("a1b2", context["sentry.event"])
    }

    @Test
    fun noEventMeansNoContextEntry() = runBlocking {
        val ops = IautiPlatform.builder("suitcase", AppInfo(version = "1.5.0")).autoRetry(false)
            .use(Primary())
            .use(sentryPlugin(setTag = { _, _ -> }, lastEventId = { null }))
            .build()
        assertEquals(emptyMap(), ops.feedback.preview(FeedbackDraft("hi")).context)
    }

    @Test
    fun promptOnErrorRaisesALinkedPrompt() = runBlocking {
        val errors = SentryErrors()
        val primary = Primary()
        val ops = IautiPlatform.builder("suitcase", AppInfo(version = "1.5.0")).autoRetry(false)
            .use(BundledConfig("""{"schemaVersion":1,"feedback":{"onError":true}}"""))
            .use(primary)
            .use(sentryPlugin(setTag = { _, _ -> }, lastEventId = { "last" }, promptOnError = errors))
            .build()
        errors.forward("early", "IllegalStateException") // before start: ignored
        assertNull(ops.feedback.prompt.value)
        ops.start()
        errors.forward("info", exceptionType = null, isError = false)
        assertNull(ops.feedback.prompt.value)
        errors.forward("9f3c2a1b", "IllegalArgumentException")
        val prompt = ops.feedback.prompt.value
        assertEquals("IllegalArgumentException", prompt?.errorName)
        assertEquals("sentry", prompt?.source)
        val preview = ops.feedback.preview(FeedbackDraft("It crashed"))
        assertEquals("9f3c2a1b", preview.context["sentry.event"]) // the prompt's event wins over lastEventId
        ops.feedback.submit(preview)
        assertEquals("sentry", primary.reports.single().context["error.source"])
        assertNull(ops.feedback.prompt.value)
    }

    @Test
    fun promptOnErrorIsQuietWhileOnErrorIsOff() = runBlocking {
        val errors = SentryErrors()
        val ops = IautiPlatform.builder("suitcase", AppInfo(version = "1.5.0")).autoRetry(false)
            .use(BundledConfig("""{"schemaVersion":1}"""))
            .use(Primary())
            .use(sentryPlugin(setTag = { _, _ -> }, lastEventId = { null }, promptOnError = errors))
            .build()
        ops.start()
        errors.forward("evt", "IllegalStateException")
        assertNull(ops.feedback.prompt.value)
    }

    @Test
    fun capturedErrorFilter() {
        assertEquals(CapturedError("X", "e"), SentryErrors.capturedError("e", "X", isError = false))
        assertEquals(CapturedError(null, "e"), SentryErrors.capturedError("e", null, isError = true))
        assertNull(SentryErrors.capturedError("e", null, isError = false))
    }
}
