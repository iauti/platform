package com.iautilabs.platform

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull
import kotlinx.serialization.json.put

/** A file attached to a report. Either [data] (base64) or [url] is set. */
public data class Attachment(
    val filename: String,
    val contentType: String,
    val data: String? = null,
    val url: String? = null,
    val bytes: Long,
)

public data class ReportApp(
    val id: String,
    val platform: String,
    val version: String,
    val build: Long? = null,
    val osVersion: String? = null,
    val locale: String? = null,
    /** Where this build came from (`play`, `sideload`, `dev`…). Left out of the JSON when unknown. */
    val installSource: String? = null,
)

public data class ReportUpdate(val ruleId: String?, val outcome: Outcome, val manifestVersion: Long?)

/** What a feedback sink receives (spec §11). Everything in it is shown to the user before sending. */
public data class FeedbackReport(
    val id: String,
    val kind: String,
    val message: String,
    val email: String?,
    val context: Map<String, String>,
    val attachments: List<Attachment>,
    val app: ReportApp,
    val update: ReportUpdate?,
    /** ISO 8601, UTC. */
    val createdAt: String,
) {
    /** The spec §11 JSON shape. */
    public fun toJson(): String = toJsonObject().toString()

    internal fun toJsonObject(): JsonObject = buildJsonObject {
        put("id", id)
        put("kind", kind)
        put("message", message)
        put("email", email)
        put("context", JsonObject(context.mapValues { JsonPrimitive(it.value) }))
        put("attachments", buildJsonArray {
            for (a in attachments) add(buildJsonObject {
                put("filename", a.filename)
                put("contentType", a.contentType)
                put("data", a.data)
                put("url", a.url)
                put("bytes", a.bytes)
            })
        })
        put("app", buildJsonObject {
            put("id", app.id)
            put("platform", app.platform)
            put("version", app.version)
            put("build", app.build)
            put("osVersion", app.osVersion)
            put("locale", app.locale)
            app.installSource?.let { put("installSource", it) }
        })
        put("update", update?.let { u ->
            buildJsonObject {
                put("ruleId", u.ruleId)
                put("outcome", u.outcome.wire)
                put("manifestVersion", u.manifestVersion)
            }
        } ?: JsonNull)
        put("createdAt", createdAt)
    }

    public companion object {
        /** Reads [toJson] output back; null if it is not a report. */
        public fun fromJson(text: String): FeedbackReport? = try {
            fromJsonObject(Json.parseToJsonElement(text).jsonObject)
        } catch (_: Exception) {
            null
        }

        internal fun fromJsonObject(o: JsonObject): FeedbackReport {
            fun JsonObject.s(key: String) = (this[key] as? JsonPrimitive)?.takeIf { it.isString }?.content
            fun JsonObject.l(key: String) = (this[key] as? JsonPrimitive)?.longOrNull
            val app = o.getValue("app").jsonObject
            val update = o["update"] as? JsonObject
            return FeedbackReport(
                id = o.s("id")!!,
                kind = o.s("kind")!!,
                message = o.s("message")!!,
                email = o.s("email"),
                context = (o["context"] as? JsonObject)?.mapValues { it.value.jsonPrimitive.content } ?: emptyMap(),
                attachments = (o["attachments"] as? JsonArray)?.map { a ->
                    val ao = a.jsonObject
                    Attachment(ao.s("filename")!!, ao.s("contentType")!!, ao.s("data"), ao.s("url"), ao.l("bytes") ?: 0)
                } ?: emptyList(),
                app = ReportApp(app.s("id")!!, app.s("platform")!!, app.s("version")!!, app.l("build"), app.s("osVersion"), app.s("locale"), app.s("installSource")),
                update = update?.let { ReportUpdate(it.s("ruleId"), Outcome.fromWire(it.s("outcome") ?: "none") ?: Outcome.NONE, it.l("manifestVersion")) },
                createdAt = o.s("createdAt")!!,
            )
        }
    }
}

/** What the user typed. [kind] is one of the config's kinds. */
public data class FeedbackDraft(
    val message: String,
    val kind: String = "bug",
    val email: String? = null,
    val attachments: List<Attachment> = emptyList(),
)

public enum class FeedbackError(public val wire: String) {
    EMPTY("empty"),
    TOO_LONG("too_long"),
    INVALID_EMAIL("invalid_email"),
    EMAIL_REQUIRED("email_required"),

    /** Feedback is turned off by the manifest. */
    DISABLED("disabled"),

    /** No feedback sink is installed. */
    NO_SINK("no_sink"),
}

public sealed class SubmitResult {
    /**
     * Saved to the queue. [sent] is true when the primary sink already took it; [threadToken] is
     * what it answered (replies: `PlatformCloud.messages`).
     */
    public data class Queued(val reportId: String, val sent: Boolean, val threadToken: String? = null) : SubmitResult()

    public data class Invalid(val error: FeedbackError) : SubmitResult()
}
