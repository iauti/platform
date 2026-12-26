package com.iautilabs.platform

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.longOrNull
import kotlinx.serialization.json.put
import java.time.Instant

/**
 * Who this install is, as far as the app chose to tell (`identify`). Personal data once it points
 * at a person: mention it in your privacy policy and call `resetIdentity()` on sign-out.
 *
 * [traits] values are strings, numbers, booleans or null; anything else is sent as its `toString()`.
 */
public data class Identity(
    val userId: String? = null,
    val traits: Map<String, Any?>? = null,
    /** The FCM / APNs / Expo token, so the dashboard can remind outdated installs to update. */
    val pushToken: String? = null,
    /** Which service issued [pushToken]. Left out, the server infers it (spec §13.1). */
    val pushTokenType: PushTokenType? = null,
) {
    /**
     * [userId] and [pushToken] replace when given; [traits] merge. A new [pushToken] brings its own
     * type (none when not given): the old type described the old token.
     */
    public fun merged(next: Identity): Identity = Identity(
        userId = next.userId ?: userId,
        traits = if (next.traits == null) traits else (traits ?: emptyMap()) + next.traits,
        pushToken = next.pushToken ?: pushToken,
        pushTokenType = if (next.pushToken != null) next.pushTokenType else next.pushTokenType ?: pushTokenType,
    )

    internal fun toJsonObject(): JsonObject = buildJsonObject {
        userId?.let { put("userId", it) }
        traits?.let { t -> put("traits", JsonObject(t.mapValues { jsonOf(it.value) })) }
        pushToken?.let { put("pushToken", it) }
        pushTokenType?.let { put("pushTokenType", it.wire) }
    }

    internal companion object {
        fun fromJsonObject(o: JsonObject): Identity = Identity(
            userId = (o["userId"] as? JsonPrimitive)?.takeIf { it.isString }?.content,
            traits = (o["traits"] as? JsonObject)?.mapValues { valueOf(it.value) },
            pushToken = (o["pushToken"] as? JsonPrimitive)?.takeIf { it.isString }?.content,
            pushTokenType = PushTokenType.of((o["pushTokenType"] as? JsonPrimitive)?.takeIf { it.isString }?.content),
        )

        private fun valueOf(e: JsonElement): Any? = when {
            e is JsonNull -> null
            e is JsonPrimitive && e.isString -> e.content
            e is JsonPrimitive -> e.booleanOrNull ?: e.longOrNull ?: e.doubleOrNull
            else -> e.toString()
        }
    }
}

private fun jsonOf(value: Any?): JsonElement = when (value) {
    null -> JsonNull
    is String -> JsonPrimitive(value)
    is Boolean -> JsonPrimitive(value)
    is Number -> JsonPrimitive(value)
    else -> JsonPrimitive(value.toString())
}

/** A check-in (spec §12): what this install runs, so the dashboard can count installs per version. */
public data class PresenceSnapshot(
    val installId: String,
    val app: App,
    val sessions: Int,
    /** Epoch milliseconds. */
    val firstSeenAt: Long,
    /** The final update decision; null without a manifest. */
    val update: Update?,
    /** Only after `identify`. */
    val identity: Identity?,
    /** Epoch milliseconds. */
    val at: Long,
) {
    public data class App(
        val id: String,
        val platform: String,
        val version: String,
        val build: Long? = null,
        val osVersion: String? = null,
        val locale: String? = null,
        val region: String? = null,
        val installSource: String? = null,
    )

    public data class Update(val outcome: String, val ruleId: String? = null, val target: String? = null)

    /** The spec §12 JSON. Unknown fields are left out, never `null`. */
    public fun toJson(): String = toJsonObject().toString()

    internal fun toJsonObject(): JsonObject = buildJsonObject {
        put("installId", installId)
        put("app", appJson(app))
        put("sessions", sessions)
        put("firstSeenAt", Instant.ofEpochMilli(firstSeenAt).toString())
        update?.let { put("update", updateJson(it)) }
        identity?.let { put("identity", it.toJsonObject()) }
        put("at", Instant.ofEpochMilli(at).toString())
    }

    /** Spec §12: what makes a check-in worth sending before the interval. */
    public val dedupKey: String get() = presenceKey(app, update, identity)
}

private fun String?.present(): String? = this?.takeIf { it.isNotEmpty() }

private fun appJson(a: PresenceSnapshot.App): JsonObject = buildJsonObject {
    put("id", a.id)
    put("platform", a.platform)
    put("version", a.version)
    a.build?.let { put("build", it) }
    a.osVersion.present()?.let { put("osVersion", it) }
    a.locale.present()?.let { put("locale", it) }
    a.region.present()?.let { put("region", it) }
    a.installSource.present()?.let { put("installSource", it) }
}

private fun updateJson(u: PresenceSnapshot.Update): JsonObject = buildJsonObject {
    put("outcome", u.outcome)
    u.ruleId.present()?.let { put("ruleId", it) }
    u.target.present()?.let { put("target", it) }
}

/** Spec §12 dedup key: `app`, `update` and `identity` as JSON with object keys sorted. */
public fun presenceKey(app: PresenceSnapshot.App, update: PresenceSnapshot.Update?, identity: Identity?): String =
    canonical(
        buildJsonObject {
            put("app", appJson(app))
            put("update", update?.let(::updateJson) ?: JsonNull)
            put("identity", identity?.toJsonObject() ?: JsonNull)
        },
    )

private fun canonical(e: JsonElement): String = when (e) {
    is JsonObject -> e.keys.sorted().joinToString(",", "{", "}") { "${JsonPrimitive(it)}:${canonical(e.getValue(it))}" }
    is JsonArray -> e.joinToString(",", "[", "]") { canonical(it) }
    else -> e.toString()
}

/** Spec §12: send when forced, the first time, when the key changed, or once the interval passed. */
public fun checkInDue(lastKey: String?, lastAt: Long?, key: String, now: Long, intervalMs: Long, force: Boolean = false): Boolean =
    force || lastKey == null || lastAt == null || lastKey != key || now - lastAt >= intervalMs

/**
 * Receives check-ins (on start, refresh, when the update decision changes, after `identify`).
 * Throwing is fine: a failed check-in is not queued, the next start or check sends a fresh one.
 */
public interface PresenceSink {
    public val name: String
    public suspend fun report(snapshot: PresenceSnapshot)
}

internal fun identityFromJson(text: String): Identity? = try {
    Identity.fromJsonObject(Json.parseToJsonElement(text).jsonObject)
} catch (_: Exception) {
    null
}
