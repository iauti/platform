package com.iautilabs.platform

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.doubleOrNull
import java.time.Instant
import java.time.OffsetDateTime

/** Thrown inside the parser when a rule, notice or moment is malformed; it is then dropped. */
private class Malformed(message: String) : Exception(message)

internal object ManifestParser {
    private val json = Json { isLenient = false }

    fun parse(text: String): Manifest? {
        val root = try {
            json.parseToJsonElement(text)
        } catch (_: Exception) {
            return null
        }
        return parse(root)
    }

    fun parse(root: JsonElement): Manifest? {
        if (root !is JsonObject) return null
        val schema = (root["schemaVersion"] as? JsonPrimitive)?.takeIf { !it.isString }?.doubleOrNull
        if (schema != 1.0) return null
        return Manifest(
            schemaVersion = 1,
            app = root.string("app"),
            manifestVersion = root.number("manifestVersion")?.toLong(),
            publishedAt = root.string("publishedAt"),
            platforms = (root["platforms"] as? JsonObject)
                ?.mapNotNull { (key, value) -> (value as? JsonObject)?.let { key to platform(it) } }
                ?.toMap()
                ?: emptyMap(),
            rules = (root["rules"] as? JsonArray)?.mapNotNull { keep { rule(it) } } ?: emptyList(),
            notices = (root["notices"] as? JsonArray)?.mapNotNull { keep { notice(it) } } ?: emptyList(),
            feedback = (root["feedback"] as? JsonObject)?.let { feedback(it) },
            review = (root["review"] as? JsonObject)?.let { review(it) },
        )
    }

    private inline fun <T> keep(block: () -> T): T? = try {
        block()
    } catch (_: Malformed) {
        null
    }

    private fun platform(o: JsonObject) = PlatformEntry(
        minimum = o.string("minimum"),
        latest = o.string("latest"),
        minOs = o.string("minOs"),
        storeUrl = o.string("storeUrl"),
        skip = o.strings("skip") ?: emptyList(),
        exempt = o.strings("exempt") ?: emptyList(),
        message = (o["message"] as? JsonObject)?.let { localized(it) },
        format = TextFormat.fromWire(o.string("format")),
        image = o.string("image"),
    )

    private fun rule(e: JsonElement): Rule {
        val o = e as? JsonObject ?: throw Malformed("rule is not an object")
        val id = o.string("id")?.takeIf { it.isNotEmpty() } ?: throw Malformed("rule without id")
        val outcome = o.string("outcome")?.let { Outcome.fromWire(it) } ?: throw Malformed("rule outcome")
        return Rule(
            id = id,
            `when` = condition(o["when"]),
            outcome = outcome,
            target = o.string("target"),
            message = (o["message"] as? JsonObject)?.let { localized(it) },
            format = TextFormat.fromWire(o.string("format")),
            image = o.string("image"),
            url = o.string("url"),
        )
    }

    private fun notice(e: JsonElement): Notice {
        val o = e as? JsonObject ?: throw Malformed("notice is not an object")
        val id = o.string("id")?.takeIf { it.isNotEmpty() } ?: throw Malformed("notice without id")
        val text = o["text"] as? JsonObject ?: throw Malformed("notice without text")
        return Notice(
            id = id,
            `when` = condition(o["when"]),
            style = if (o.string("style") == "sheet") NoticeStyle.SHEET else NoticeStyle.BANNER,
            dismissible = o.bool("dismissible") ?: true,
            url = o.string("url"),
            text = localized(text),
            format = TextFormat.fromWire(o.string("format")),
        )
    }

    private fun feedback(o: JsonObject) = FeedbackSettings(
        enabled = o.bool("enabled"),
        `when` = keep { condition(o["when"]) } ?: if (o["when"] != null) NEVER else null,
        shake = o.bool("shake"),
        onError = o.bool("onError"),
        screenshot = o.bool("screenshot"),
        email = o.string("email")?.takeIf { it in setOf("optional", "required", "hidden") },
        kinds = o.strings("kinds"),
        maxLength = o.number("maxLength")?.toInt(),
        triggers = (o["triggers"] as? JsonObject)?.let { triggers(it) },
    )

    private val KINDS = setOf("bug", "idea", "question", "praise")

    private fun triggers(o: JsonObject): Map<FeedbackTrigger, FeedbackTriggerSettings> = buildMap {
        for (trigger in FeedbackTrigger.entries) {
            val t = o[trigger.wire] as? JsonObject ?: continue
            val action = if (t["action"] == null) null else FeedbackTriggerAction.fromWire(t.string("action")) ?: continue
            put(
                trigger,
                FeedbackTriggerSettings(
                    action = action,
                    screenshot = FeedbackScreenshotMode.fromWire(t.string("screenshot")),
                    kind = t.string("kind")?.takeIf { it in KINDS },
                    userCanDisable = t.bool("userCanDisable"),
                ),
            )
        }
    }

    private fun review(o: JsonObject) = ReviewSettings(
        enabled = o.bool("enabled"),
        cooldownDays = o.number("cooldownDays"),
        maxPerYear = o.number("maxPerYear")?.toInt(),
        moments = (o["moments"] as? JsonArray)?.mapNotNull { m ->
            keep {
                val mo = m as? JsonObject ?: throw Malformed("moment is not an object")
                ReviewMoment(
                    id = mo.string("id") ?: throw Malformed("moment without id"),
                    `when` = condition(mo["when"]),
                    minSessions = mo.number("minSessions")?.toInt(),
                    minDaysSinceInstall = mo.number("minDaysSinceInstall"),
                    oncePerVersion = mo.bool("oncePerVersion"),
                )
            }
        } ?: emptyList(),
    )

    /** A condition that never matches, used when a `when` cannot be read and failing closed is safer. */
    private val NEVER = Condition(platform = emptyList())

    /** Absent → null. Present but malformed → [Malformed], so the owning entry is dropped. */
    private fun condition(e: JsonElement?): Condition? {
        if (e == null || e is JsonNull) return null
        val o = e as? JsonObject ?: throw Malformed("when is not an object")
        return Condition(
            platform = o["platform"]?.let { p ->
                when {
                    p is JsonPrimitive && p.isString -> listOf(p.content)
                    else -> stringList(p) ?: throw Malformed("platform")
                }
            },
            version = o["version"]?.let { versionRange(it) },
            os = o["os"]?.let { versionRange(it) },
            build = o["build"]?.let { numberRange(it) },
            installSource = o["installSource"]?.let { stringList(it) ?: throw Malformed("installSource") },
            region = o["region"]?.let { stringList(it) ?: throw Malformed("region") },
            rollout = o["rollout"]?.let { numberOf(it) ?: throw Malformed("rollout") },
            installAllowlist = o["installAllowlist"]?.let { stringList(it) ?: throw Malformed("installAllowlist") },
            window = o["window"]?.let { w ->
                val wo = w as? JsonObject ?: throw Malformed("window")
                TimeWindow(
                    from = wo["from"]?.let { timeOf(it) },
                    until = wo["until"]?.let { timeOf(it) },
                )
            },
            facts = o["facts"]?.let { f ->
                val list = f as? JsonArray ?: throw Malformed("facts")
                list.map { factCondition(it) }
            },
        )
    }

    private fun versionRange(e: JsonElement): VersionRange {
        val o = e as? JsonObject ?: throw Malformed("version range")
        fun s(key: String) = o[key]?.let { v -> (v as? JsonPrimitive)?.takeIf { it.isString }?.content ?: throw Malformed(key) }
        return VersionRange(
            eq = s("eq"), ne = s("ne"), lt = s("lt"), lte = s("lte"), gt = s("gt"), gte = s("gte"),
            `in` = o["in"]?.let { stringList(it) ?: throw Malformed("in") },
        )
    }

    private fun numberRange(e: JsonElement): NumberRange {
        val o = e as? JsonObject ?: throw Malformed("number range")
        fun n(key: String) = o[key]?.let { numberOf(it) ?: throw Malformed(key) }
        return NumberRange(
            eq = n("eq"), ne = n("ne"), lt = n("lt"), lte = n("lte"), gt = n("gt"), gte = n("gte"),
            `in` = o["in"]?.let { list -> (list as? JsonArray)?.map { numberOf(it) ?: throw Malformed("in") } ?: throw Malformed("in") },
        )
    }

    private fun factCondition(e: JsonElement): FactCondition {
        val o = e as? JsonObject ?: throw Malformed("fact condition")
        val fact = o.string("fact") ?: throw Malformed("fact name")
        fun n(key: String) = o[key]?.let { numberOf(it) ?: throw Malformed(key) }
        return FactCondition(
            fact = fact,
            eq = o["eq"]?.let { factValue(it) },
            ne = o["ne"]?.let { factValue(it) },
            `in` = o["in"]?.let { list -> (list as? JsonArray)?.map { factValue(it) } ?: throw Malformed("in") },
            lt = n("lt"), lte = n("lte"), gt = n("gt"), gte = n("gte"),
            exists = o["exists"]?.let { (it as? JsonPrimitive)?.takeIf { p -> !p.isString }?.booleanOrNull ?: throw Malformed("exists") },
        )
    }

    fun factValue(e: JsonElement): FactValue = when {
        e is JsonNull -> FactValue.Null
        e is JsonPrimitive && e.isString -> FactValue.Str(e.content)
        e is JsonPrimitive && e.booleanOrNull != null -> FactValue.Bool(e.booleanOrNull!!)
        e is JsonPrimitive && e.doubleOrNull != null -> FactValue.Num(e.doubleOrNull!!)
        else -> throw Malformed("fact value")
    }

    fun localized(o: JsonObject): LocalizedText {
        val out = LinkedHashMap<String, Text>()
        for ((locale, value) in o) {
            val t = value as? JsonObject ?: continue
            out[locale] = Text(title = t.string("title"), body = t.string("body"), action = t.string("action"))
        }
        return out
    }

    private fun timeOf(e: JsonElement): Long {
        val p = e as? JsonPrimitive ?: throw Malformed("time")
        // Spec §3: window times are ISO 8601 strings; a number makes the entry malformed.
        if (!p.isString) throw Malformed("time")
        return parseTime(p.content) ?: throw Malformed("time")
    }

    private fun numberOf(e: JsonElement): Double? = (e as? JsonPrimitive)?.takeIf { !it.isString }?.doubleOrNull

    private fun stringList(e: JsonElement): List<String>? {
        val arr = e as? JsonArray ?: return null
        return arr.map { (it as? JsonPrimitive)?.takeIf { p -> p.isString }?.content ?: return null }
    }

    private fun JsonObject.string(key: String) = (this[key] as? JsonPrimitive)?.takeIf { it.isString }?.content
    private fun JsonObject.number(key: String) = this[key]?.let { numberOf(it) }
    private fun JsonObject.bool(key: String) = (this[key] as? JsonPrimitive)?.takeIf { !it.isString }?.booleanOrNull
    private fun JsonObject.strings(key: String) = this[key]?.let { stringList(it) }
}

/** ISO 8601 to epoch milliseconds, or null. */
public fun parseTime(value: String): Long? =
    try {
        Instant.parse(value).toEpochMilli()
    } catch (_: Exception) {
        try {
            OffsetDateTime.parse(value).toInstant().toEpochMilli()
        } catch (_: Exception) {
            null
        }
    }
