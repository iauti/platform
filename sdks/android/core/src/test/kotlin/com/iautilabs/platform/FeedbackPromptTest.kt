package com.iautilabs.platform

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.long
import org.junit.jupiter.api.DynamicTest
import org.junit.jupiter.api.TestFactory
import java.io.File
import java.util.concurrent.CopyOnWriteArrayList
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertIs
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** A shake source the test fires by hand. */
internal class FakeShake : ShakeSource {
    val listeners = CopyOnWriteArrayList<() -> Unit>()
    override fun onShake(listener: () -> Unit): AutoCloseable {
        listeners += listener
        return AutoCloseable { listeners -= listener }
    }
    fun fire() = listeners.forEach { it() }
}

/** A system-screenshot source and a screen capture the test drives by hand. */
internal class FakeScreen : ScreenshotSource, ScreenCapture {
    val listeners = CopyOnWriteArrayList<() -> Unit>()
    @Volatile var captures = 0
    override fun onScreenshot(listener: () -> Unit): AutoCloseable {
        listeners += listener
        return AutoCloseable { listeners -= listener }
    }
    override suspend fun capture(): Attachment {
        captures += 1
        return Attachment("screen.jpg", "image/jpeg", data = "AAAA", bytes = 3)
    }
    fun fire() = listeners.forEach { it() }
}

internal class AcceptingSink : FeedbackSink {
    val received = CopyOnWriteArrayList<FeedbackReport>()
    override val name = "primary"
    override val acceptsAttachments = true
    override suspend fun submit(report: FeedbackReport): SinkResult {
        received += report
        return SinkResult()
    }
}

/** Waits for background collectors (the shake gate) to catch up. */
internal suspend fun eventually(condition: () -> Boolean) {
    withTimeout(2_000) { while (!condition()) delay(5) }
}

internal class PromptClient(
    feedback: String,
    cooldownMs: Long? = null,
    val storage: KeyValueStorage = MemoryStorage(),
    extra: (IautiPlatform.Builder) -> Unit = {},
) {
    var now = 1_766_397_600_000L // 2026-12-22T10:00:00Z
    val sink = AcceptingSink()
    val shake = FakeShake()
    val screen = FakeScreen()
    val prompts = CopyOnWriteArrayList<FeedbackPrompt>()
    val ops: IautiPlatform = IautiPlatform.builder("test", AppInfo(platform = "ios", version = "1.0.0"))
        .use(BundledConfig("""{"schemaVersion":1,"feedback":$feedback}"""))
        .use(sink)
        .use(shake)
        .use(screen as ScreenshotSource)
        .use(screen as ScreenCapture)
        .use(storage)
        .use(Hooks(onFeedbackPrompt = { prompts += it }))
        .clock { now }
        .autoRetry(false)
        .scope(CoroutineScope(SupervisorJob() + Dispatchers.Default))
        .also { b -> cooldownMs?.let { b.errorPromptCooldown(it) } }
        .also(extra)
        .build()
}

class FeedbackPromptTest {
    private val dir = File(System.getProperty("platform.conformance") ?: "../../../spec/conformance")
    private val data = Json.parseToJsonElement(File(dir, "feedback-prompt.json").readText()).jsonObject
    private fun JsonObject.str(key: String) = (this[key] as? JsonPrimitive)?.contentOrNull

    private fun run(c: JsonObject) = runBlocking {
        val client = PromptClient(c["feedback"].toString(), (c["cooldownMs"] as? JsonPrimitive)?.long)
        val ops = client.ops
        val watch = launch { ops.feedback.prompt.collect {} }
        eventually { true }
        for (element in c.getValue("steps").jsonArray) {
            val step = element.jsonObject
            val label = "${c.str("name")} ${step.str("do")}"
            when (step.str("do")) {
                "start" -> {
                    ops.start()
                    if (ops.feedback.triggerEnabled(FeedbackTrigger.SHAKE)) eventually { client.shake.listeners.isNotEmpty() }
                    if (ops.feedback.triggerEnabled(FeedbackTrigger.SCREENSHOT)) eventually { client.screen.listeners.isNotEmpty() }
                }
                "advance" -> client.now += step.getValue("ms").jsonPrimitive.long
                "error" -> {
                    assertEquals(
                        step.getValue("expect").jsonPrimitive.booleanOrNull,
                        ops.feedback.reportError(name = step.str("name"), eventId = step.str("eventId"), source = step.str("source")),
                        label,
                    )
                    settle(ops, step)
                }
                "shake" -> {
                    client.shake.fire()
                    settle(ops, step)
                }
                "screenshot" -> {
                    client.screen.fire()
                    settle(ops, step)
                }
                "setTrigger" -> {
                    val trigger = FeedbackTrigger.fromWire(step.str("trigger"))!!
                    val on = step.getValue("on").jsonPrimitive.booleanOrNull!!
                    ops.feedback.setTriggerEnabled(trigger, on)
                    // The shake gate follows on a background collector.
                    if (trigger == FeedbackTrigger.SHAKE) eventually { client.shake.listeners.isNotEmpty() == ops.feedback.triggerEnabled(trigger) }
                }
                "dismiss" -> ops.feedback.dismissPrompt()
                "submit" -> {
                    val before = client.sink.received.size
                    val shot = if (step["attach"]?.jsonPrimitive?.booleanOrNull == true) ops.feedback.prompt.value?.screenshot else null
                    val result = ops.feedback.submit(FeedbackDraft(step.str("message")!!, attachments = listOfNotNull(shot)))
                    if (step["invalid"]?.jsonPrimitive?.booleanOrNull == true) {
                        assertIs<SubmitResult.Invalid>(result, label)
                    } else {
                        assertTrue(result is SubmitResult.Queued && result.sent, label)
                        assertEquals(before + 1, client.sink.received.size, label)
                        val expected = step.getValue("context").jsonObject.mapValues { it.value.jsonPrimitive.content }
                        assertEquals(expected, client.sink.received.last().context, label)
                        step["attachments"]?.let { assertEquals(it.jsonPrimitive.int, client.sink.received.last().attachments.size, "$label attachments") }
                    }
                }
                else -> error("unknown step $label")
            }
            if ("prompt" in step) {
                val want = step.getValue("prompt")
                val prompt = ops.feedback.prompt.value
                if (want is JsonNull) {
                    assertNull(prompt, label)
                } else {
                    val o = want.jsonObject
                    assertEquals(o.str("trigger"), prompt?.trigger?.wire, label)
                    assertEquals(o.str("errorName"), prompt?.errorName, label)
                    assertEquals(o.str("eventId"), prompt?.eventId, label)
                    assertEquals(o.str("source"), prompt?.source, label)
                    assertEquals(o.str("action"), prompt?.action?.wire, "$label action")
                    assertEquals(o.str("kind"), prompt?.kind, "$label kind")
                    assertEquals(o.str("screenshotMode") ?: "offer", prompt?.screenshotMode?.wire, "$label mode")
                    assertEquals(o["screenshot"]?.jsonPrimitive?.booleanOrNull ?: false, prompt?.screenshot != null, "$label screenshot")
                }
            }
            step["captures"]?.let { assertEquals(it.jsonPrimitive.int, client.screen.captures, "$label captures") }
            step["switches"]?.let { want ->
                val expected = want.jsonArray.map {
                    val o = it.jsonObject
                    FeedbackTriggerSwitch(FeedbackTrigger.fromWire(o.str("trigger"))!!, o.getValue("on").jsonPrimitive.booleanOrNull!!)
                }
                assertEquals(expected, ops.feedback.switches.value, "$label switches")
            }
        }
        watch.cancel()
        ops.close()
    }

    /** An `attach` capture runs in the background: wait for the prompt the step expects. */
    private suspend fun settle(ops: IautiPlatform, step: JsonObject) {
        val want = step["prompt"]
        if (want is JsonObject) eventually { ops.feedback.prompt.value?.trigger?.wire == want.str("trigger") && (want["screenshot"] == null || ops.feedback.prompt.value?.screenshot != null) }
        else delay(20)
    }

    @TestFactory
    fun conformance() = data.getValue("cases").jsonArray.map { it.jsonObject }.map { c ->
        DynamicTest.dynamicTest(c.str("name")!!) { run(c) }
    }

    @TestFactory
    fun names() = data.getValue("names").jsonArray.map { it.jsonObject }.map { c ->
        DynamicTest.dynamicTest("name ${c.str("input")}") { assertEquals(c.str("expect"), PromptFilter.errorName(c.str("input"))) }
    }

    @TestFactory
    fun tokens() = data.getValue("tokens").jsonArray.map { it.jsonObject }.map { c ->
        DynamicTest.dynamicTest("token ${c.str("input")}") { assertEquals(c.str("expect"), PromptFilter.token(c.str("input"))) }
    }

    @Test
    fun reportErrorKeepsTheTypeAndNeverTheMessage() = runBlocking {
        val client = PromptClient("""{"onError":true}""")
        val ops = client.ops
        ops.start()
        val secret = IllegalStateException("token sk-123 for anna@example.com")
        assertTrue(ops.feedback.reportError(secret, eventId = "evt-9", source = "sync"))
        assertEquals("IllegalStateException", ops.feedback.prompt.value?.errorName)
        assertEquals(listOf(FeedbackPrompt.Trigger.ERROR), client.prompts.map { it.trigger })
        ops.feedback.setContext("screen", "export")
        val preview = ops.feedback.preview(FeedbackDraft("it broke"))
        assertEquals(
            mapOf("trigger" to "error", "error.name" to "IllegalStateException", "error.source" to "sync", "sentry.event" to "evt-9", "screen" to "export"),
            preview.context,
        )
        ops.feedback.submit(preview)
        val sent = client.sink.received.single().toJson()
        assertFalse("sk-123" in sent)
        assertFalse("anna@" in sent)
        assertNull(ops.feedback.prompt.value)
        ops.close()
    }

    @Test
    fun offOrNotStartedRaisesNothing() = runBlocking {
        val early = PromptClient("""{"onError":true}""")
        assertFalse(early.ops.feedback.reportError(RuntimeException("x")))
        val off = PromptClient("{}")
        off.ops.start()
        assertFalse(off.ops.feedback.reportError(RuntimeException("x")))
        assertNull(off.ops.feedback.prompt.value)
        early.ops.close()
        off.ops.close()
    }

    @Test
    fun cooldownAndDismiss() = runBlocking {
        val client = PromptClient("""{"onError":true}""", cooldownMs = 60_000)
        val ops = client.ops
        ops.start()
        assertTrue(ops.feedback.reportError(RuntimeException("a")))
        ops.feedback.dismissPrompt()
        client.now += 59_999
        assertFalse(ops.feedback.reportError(RuntimeException("b")))
        client.now += 1
        assertTrue(ops.feedback.reportError(RuntimeException("c")))
        ops.feedback.dismissPrompt()
        ops.feedback.submit(FeedbackDraft("x"))
        assertEquals(emptyMap(), client.sink.received.single().context)
        ops.close()
    }

    @Test
    fun theShakeSourceListensOnlyWhileThePromptIsCollected() = runBlocking {
        val client = PromptClient("""{"shake":true}""")
        val ops = client.ops
        ops.start()
        delay(50)
        assertTrue(client.shake.listeners.isEmpty())
        val watch = launch { ops.feedback.prompt.collect {} }
        eventually { client.shake.listeners.size == 1 }
        client.shake.fire()
        assertEquals(FeedbackPrompt.Trigger.SHAKE, ops.feedback.prompt.value?.trigger)
        ops.feedback.submit(FeedbackDraft("shaken"))
        assertEquals(mapOf("trigger" to "shake"), client.sink.received.single().context)
        watch.cancel()
        eventually { client.shake.listeners.isEmpty() }
        ops.close()
    }

    @Test
    fun shakeOffNeverListens() = runBlocking {
        val client = PromptClient("{}")
        client.ops.start()
        val watch = launch { client.ops.feedback.prompt.collect {} }
        delay(50)
        assertTrue(client.shake.listeners.isEmpty())
        assertFalse(client.ops.feedback.shake())
        watch.cancel()
        client.ops.close()
    }

    @Test
    fun anErrorSourceRaisesPromptsWhileOnErrorIsOn() = runBlocking {
        val listeners = CopyOnWriteArrayList<(CapturedError) -> Unit>()
        val source = object : ErrorSource {
            override val name = "tracker"
            override fun onError(listener: (CapturedError) -> Unit): AutoCloseable {
                listeners += listener
                return AutoCloseable { listeners -= listener }
            }
        }
        val off = PromptClient("{}") { it.use(source) }
        off.ops.start()
        assertTrue(listeners.isEmpty())
        val on = PromptClient("""{"onError":true}""") { it.use(source) }
        assertTrue(listeners.isEmpty())
        on.ops.start()
        assertEquals(1, listeners.size)
        listeners.forEach { it(CapturedError("TypeError", "abc123")) }
        val prompt = on.ops.feedback.prompt.first { it != null }!!
        assertEquals(FeedbackPrompt(FeedbackPrompt.Trigger.ERROR, on.now, "abc123", "TypeError", "tracker"), prompt)
        off.ops.close()
        on.ops.close()
    }

    @Test
    fun theUsersSwitchIsKeptOnTheDevice() = runBlocking {
        val storage = MemoryStorage()
        val feedback = """{"triggers":{"shake":{"action":"form","userCanDisable":true}}}"""
        val first = PromptClient(feedback, storage = storage)
        first.ops.start()
        assertTrue(first.ops.feedback.triggerEnabled(FeedbackTrigger.SHAKE))
        first.ops.feedback.setTriggerEnabled(FeedbackTrigger.SHAKE, false)
        assertFalse(first.ops.feedback.triggerEnabled(FeedbackTrigger.SHAKE))
        eventually { kotlinx.coroutines.runBlocking { storage.get("platform.test.feedback.triggersOff") } == "[\"shake\"]" }
        first.ops.close()
        val again = PromptClient(feedback, storage = storage)
        again.ops.start()
        assertFalse(again.ops.feedback.triggerEnabled(FeedbackTrigger.SHAKE))
        assertEquals(listOf(FeedbackTriggerSwitch(FeedbackTrigger.SHAKE, false)), again.ops.feedback.switches.value)
        assertFalse(again.ops.feedback.shake())
        again.ops.close()
    }

    @Test
    fun hooksGetThePromptWithoutTheImage() = runBlocking {
        val client = PromptClient("""{"triggers":{"shake":{"action":"form","screenshot":"attach"}}}""")
        client.ops.start()
        assertTrue(client.ops.feedback.shake())
        eventually { client.prompts.isNotEmpty() }
        assertEquals("AAAA", client.ops.feedback.prompt.value?.screenshot?.data)
        assertEquals("screen.jpg", client.prompts.single().screenshot?.filename)
        assertNull(client.prompts.single().screenshot?.data)
        client.ops.close()
    }
}
