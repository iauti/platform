package com.iautilabs.platform

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.long
import org.junit.jupiter.api.DynamicTest
import org.junit.jupiter.api.TestFactory
import java.io.File
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull

/** Runs every case in spec/conformance (path from the `platform.conformance` system property). */
class ConformanceTest {
    private val dir = File(System.getProperty("platform.conformance") ?: "../../../spec/conformance")

    private fun load(name: String): JsonObject = Json.parseToJsonElement(File(dir, name).readText()).jsonObject
    private fun cases(name: String) = load(name).getValue("cases").jsonArray.map { it.jsonObject }
    private fun JsonObject.str(key: String) = (this[key] as? JsonPrimitive)?.contentOrNull

    private fun manifestOf(e: JsonElement?): Manifest? =
        if (e == null || e is JsonNull) null else ManifestParser.parse(e)

    private fun contextOf(o: JsonObject) = EvalContext(
        platform = o.str("platform")!!,
        version = o.str("version")!!,
        build = (o["build"] as? JsonPrimitive)?.long,
        osVersion = o.str("osVersion"),
        region = o.str("region"),
        locale = o.str("locale"),
        installSource = o.str("installSource"),
        installId = o.str("installId"),
        installHash = o.str("installHash"),
        now = parseTime(o.str("now")!!)!!,
    )

    private fun factsOf(e: JsonElement?): Facts =
        (e as? JsonObject)?.mapValues { ManifestParser.factValue(it.value) } ?: emptyMap()

    @TestFactory
    fun versions() = cases("versions.json").map { c ->
        DynamicTest.dynamicTest("${c.str("a")} vs ${c.str("b")}") {
            assertEquals(c.getValue("cmp").jsonPrimitive.int, compareVersions(c.str("a")!!, c.str("b")!!))
        }
    }

    @TestFactory
    fun hash(): List<DynamicTest> {
        val data = load("hash.json")
        val fnv = data.getValue("fnv1a32").jsonArray.map { it.jsonObject }.map { c ->
            DynamicTest.dynamicTest("fnv1a32 ${c.str("input")}") {
                val input = c.str("input")!!
                assertEquals(c.getValue("fnv1a32").jsonPrimitive.long, fnv1a32(input))
                val parts = input.split(':')
                if (parts.size > 1) {
                    assertEquals(c.getValue("bucket").jsonPrimitive.int, rolloutBucket(parts[0], parts.drop(1).joinToString(":")))
                }
            }
        }
        val sha = data.getValue("sha256").jsonArray.map { it.jsonObject }.map { c ->
            DynamicTest.dynamicTest("sha256 ${c.str("input")!!.take(20)}") {
                assertEquals(c.str("sha256"), sha256Hex(c.str("input")!!))
            }
        }
        return fnv + sha
    }

    @TestFactory
    fun manifest() = cases("manifest.json").map { c ->
        DynamicTest.dynamicTest(c.str("name")!!) {
            val input = c.getValue("input")
            val text = if (input is JsonPrimitive && input.isString) input.content else input.toString()
            val m = Manifest.parse(text)
            val expect = c["expect"]
            if (expect == null || expect is JsonNull) {
                assertNull(m)
            } else {
                assertNotNull(m)
                assertEquals(expect.jsonObject.getValue("rules").jsonPrimitive.int, m.rules.size)
                assertEquals(expect.jsonObject.getValue("notices").jsonPrimitive.int, m.notices.size)
                expect.jsonObject["moments"]?.let {
                    assertEquals(it.jsonPrimitive.int, m.review?.moments?.size ?: 0)
                }
            }
        }
    }

    @TestFactory
    fun update() = cases("update.json").map { c ->
        DynamicTest.dynamicTest(c.str("name")!!) {
            val store = c["storeVersion"]?.let { (it as? JsonPrimitive)?.contentOrNull }
            val r = evaluateUpdate(manifestOf(c["manifest"]), contextOf(c.getValue("context").jsonObject), factsOf(c["facts"]), store)
            val actual: Map<String, String?> = mapOf(
                "outcome" to r.outcome.wire,
                "reason" to r.reason.wire,
                "ruleId" to r.ruleId,
                "target" to r.target,
                "storeUrl" to r.storeUrl,
                "url" to r.url,
                "format" to r.format?.wire,
                "image" to r.image,
            )
            for ((key, value) in c.getValue("expect").jsonObject) {
                require(key in actual) { "unknown expect key $key" }
                val expected = if (value is JsonNull) null else value.jsonPrimitive.content
                assertEquals(expected, actual[key], "key $key")
            }
        }
    }

    @TestFactory
    fun prompt() = cases("prompt.json").map { c ->
        DynamicTest.dynamicTest(c.str("name")!!) {
            val r = evaluateUpdate(manifestOf(c["manifest"]), contextOf(c.getValue("context").jsonObject), emptyMap(), null)
            val expect = c.getValue("expect").jsonObject
            assertEquals(expect.getValue("outcome").jsonPrimitive.content, r.outcome.wire)
            val key = expect.getValue("promptKey").let { if (it is JsonNull) null else it.jsonPrimitive.content }
            assertEquals(key, updatePromptKey(r))
        }
    }

    @TestFactory
    fun notices() = cases("notices.json").map { c ->
        DynamicTest.dynamicTest(c.str("name")!!) {
            val dismissed = (c["dismissed"] as? JsonArray)?.map { it.jsonPrimitive.content } ?: emptyList()
            val ids = evaluateNotices(manifestOf(c["manifest"]), contextOf(c.getValue("context").jsonObject), factsOf(c["facts"]), dismissed).map { it.id }
            assertEquals(c.getValue("expect").jsonArray.map { it.jsonPrimitive.content }, ids)
        }
    }

    @TestFactory
    fun review() = cases("review.json").map { c ->
        DynamicTest.dynamicTest(c.str("name")!!) {
            val h = c.getValue("history").jsonObject
            val history = ReviewHistory(
                sessions = h.getValue("sessions").jsonPrimitive.int,
                firstSeenAt = time(h.getValue("firstSeenAt")),
                prompts = h.getValue("prompts").jsonArray.map {
                    val p = it.jsonObject
                    ReviewPrompt(time(p.getValue("at")), p.str("version")!!)
                },
            )
            val d = evaluateReview(manifestOf(c["manifest"]), contextOf(c.getValue("context").jsonObject), factsOf(c["facts"]), c.str("moment")!!, history)
            val expect = c.getValue("expect").jsonObject
            assertEquals(expect.getValue("show").jsonPrimitive.booleanOrNull, d.show)
            assertEquals(expect.str("reason"), d.reason.wire)
        }
    }

    private fun time(e: JsonElement): Long {
        val p = e.jsonPrimitive
        return if (p.isString) parseTime(p.content)!! else p.doubleOrNull!!.toLong()
    }

    @TestFactory
    fun feedback() = cases("feedback.json").map { c ->
        DynamicTest.dynamicTest(c.str("name")!!) {
            val f = resolveFeedbackConfig(manifestOf(c["manifest"]), contextOf(c.getValue("context").jsonObject))
            val actual: Map<String, Any> = mapOf(
                "enabled" to f.enabled,
                "shake" to f.shake,
                "onError" to f.onError,
                "screenshot" to f.screenshot,
                "email" to f.email,
                "kinds" to f.kinds,
                "maxLength" to f.maxLength,
            )
            for ((key, value) in c.getValue("expect").jsonObject) {
                if (key == "triggers") {
                    for ((name, want) in value.jsonObject) {
                        val t = f.trigger(FeedbackTrigger.fromWire(name)!!)
                        val w = want.jsonObject
                        assertEquals(w.getValue("action").jsonPrimitive.content, t.action.wire, "$name action")
                        assertEquals(w.getValue("screenshot").jsonPrimitive.content, t.screenshot.wire, "$name screenshot")
                        assertEquals((w["kind"] as? JsonPrimitive)?.content, t.kind, "$name kind")
                        assertEquals(w.getValue("userCanDisable").jsonPrimitive.booleanOrNull, t.userCanDisable, "$name userCanDisable")
                    }
                    continue
                }
                val expected: Any = when {
                    value is JsonArray -> value.map { it.jsonPrimitive.content }
                    value.jsonPrimitive.isString -> value.jsonPrimitive.content
                    value.jsonPrimitive.booleanOrNull != null -> value.jsonPrimitive.booleanOrNull!!
                    else -> value.jsonPrimitive.int
                }
                assertEquals(expected, actual[key], "key $key")
            }
        }
    }

    @TestFactory
    fun text() = cases("text.json").map { c ->
        DynamicTest.dynamicTest("${c.str("locale")}") {
            val text = ManifestParser.localized(c.getValue("text").jsonObject)
            assertEquals(c.str("expect"), pickText(text, c.str("locale"))?.title)
        }
    }

    @TestFactory
    fun markdown() = cases("markdown.json").map { c ->
        DynamicTest.dynamicTest(c.str("name")!!) {
            fun inline(v: JsonElement): TextInline = when {
                v is JsonPrimitive -> TextInline.Plain(v.content)
                "b" in v.jsonObject -> TextInline.Bold(v.jsonObject.getValue("b").jsonArray.map(::inline))
                "i" in v.jsonObject -> TextInline.Italic(v.jsonObject.getValue("i").jsonArray.map(::inline))
                else -> TextInline.Link(v.jsonObject.getValue("a").jsonPrimitive.content, v.jsonObject.getValue("c").jsonArray.map(::inline))
            }
            fun items(v: JsonElement) = v.jsonArray.map { item -> item.jsonArray.map(::inline) }
            val expected = c.getValue("expect").jsonArray.map { b ->
                val o = b.jsonObject
                when {
                    "p" in o -> TextBlock.Paragraph(o.getValue("p").jsonArray.map(::inline))
                    "ul" in o -> TextBlock.Bullets(items(o.getValue("ul")))
                    else -> TextBlock.Numbered(items(o.getValue("ol")), o.getValue("start").jsonPrimitive.int)
                }
            }
            assertEquals(expected, parseText(c.str("input")!!))
        }
    }

    private fun presenceApp(o: JsonObject) = PresenceSnapshot.App(
        id = o.str("id")!!, platform = o.str("platform")!!, version = o.str("version")!!,
        build = (o["build"] as? JsonPrimitive)?.long, osVersion = o.str("osVersion"), locale = o.str("locale"),
        region = o.str("region"), installSource = o.str("installSource"),
    )

    private fun presenceUpdate(e: JsonElement?) = (e as? JsonObject)?.let {
        PresenceSnapshot.Update(it.str("outcome")!!, it.str("ruleId"), it.str("target"))
    }

    private fun identity(e: JsonElement?) = (e as? JsonObject)?.let { Identity.fromJsonObject(it) }

    /** Objects compare without key order; ISO times compare as instants. */
    private fun normalized(e: JsonElement, key: String? = null): Any? = when {
        e is JsonObject -> e.mapValues { (k, v) -> normalized(v, k) }
        e is JsonArray -> e.map { normalized(it) }
        (key == "at" || key == "firstSeenAt") && e is JsonPrimitive -> parseTime(e.content)
        e is JsonPrimitive && !e.isString -> e.doubleOrNull ?: e.booleanOrNull
        else -> (e as? JsonPrimitive)?.content
    }

    @TestFactory
    fun presenceSnapshot() = load("presence.json").getValue("snapshot").jsonArray.map { it.jsonObject }.map { c ->
        DynamicTest.dynamicTest(c.str("name")!!) {
            val i = c.getValue("input").jsonObject
            val snapshot = PresenceSnapshot(
                installId = i.str("installId")!!,
                app = presenceApp(i.getValue("app").jsonObject),
                sessions = i.getValue("sessions").jsonPrimitive.int,
                firstSeenAt = parseTime(i.str("firstSeenAt")!!)!!,
                update = presenceUpdate(i["update"]),
                identity = identity(i["identity"]),
                at = parseTime(i.str("now")!!)!!,
            )
            assertEquals(normalized(c.getValue("expect")), normalized(Json.parseToJsonElement(snapshot.toJson())))
        }
    }

    @TestFactory
    fun presenceDue() = load("presence.json").getValue("due").jsonArray.map { it.jsonObject }.map { c ->
        DynamicTest.dynamicTest(c.str("name")!!) {
            fun key(o: JsonObject) = presenceKey(presenceApp(o.getValue("app").jsonObject), presenceUpdate(o["update"]), identity(o["identity"]))
            val now = 1_800_000_000_000L
            val previous = c["previous"] as? JsonObject
            val due = checkInDue(
                lastKey = previous?.let(::key),
                lastAt = previous?.let { now - c.getValue("elapsedSeconds").jsonPrimitive.long * 1000 },
                key = key(c.getValue("current").jsonObject),
                now = now,
                intervalMs = c.getValue("intervalSeconds").jsonPrimitive.long * 1000,
                force = c.getValue("force").jsonPrimitive.booleanOrNull!!,
            )
            assertEquals(c.getValue("expect").jsonPrimitive.booleanOrNull, due)
        }
    }

    @TestFactory
    fun pushNotification() = load("push.json").getValue("notification").jsonArray.map { it.jsonObject }.map { c ->
        DynamicTest.dynamicTest(c.str("name")!!) {
            val e = c["expect"] as? JsonObject
            val expected = e?.let { UpdateNotification(target = it.str("target"), storeUrl = it.str("storeUrl")) }
            assertEquals(expected, UpdateNotification.parse(c.getValue("payload").toString()))
        }
    }

    @org.junit.jupiter.api.Test
    fun updateReminderFromFcmData() {
        val data = mapOf("iauti" to """{"type":"update","target":"2.0.0","storeUrl":"market://details?id=a.b"}""", "other" to "x")
        assertEquals(UpdateNotification("2.0.0", "market://details?id=a.b"), UpdateNotification.fromData(data))
        assertNull(UpdateNotification.fromData(mapOf("screen" to "inbox")))
        assertEquals(PushTokenType.EXPO, PushTokenType.of("expo"))
        assertNull(PushTokenType.of("hms"))
    }

    @org.junit.jupiter.api.Test
    fun aNewPushTokenBringsItsOwnType() {
        val a = Identity(pushToken = "ExponentPushToken[a]", pushTokenType = PushTokenType.EXPO)
        assertEquals(PushTokenType.EXPO, a.merged(Identity(userId = "u1")).pushTokenType)
        val b = a.merged(Identity(pushToken = "f0"))
        assertEquals("f0", b.pushToken)
        assertNull(b.pushTokenType)
    }

    @org.junit.jupiter.api.Test
    fun formattedTextReadsAsPlainText() {
        assertEquals("Hi there\n\n• a\n• b\n\n2. c", textToPlain(parseText("**Hi** [there](https://x.y)\n\n- a\n- b\n\n2. c")))
    }
}
