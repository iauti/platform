package com.iautilabs.platform

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull

/** The push service a token belongs to (spec §13.1). Optional: the server infers it. */
public enum class PushTokenType(public val wire: String) {
    APNS("apns"),
    FCM("fcm"),
    EXPO("expo");

    public companion object {
        /** The type for a wire value, or null for anything unknown. */
        public fun of(value: String?): PushTokenType? = entries.firstOrNull { it.wire == value }
    }
}

/**
 * An update reminder sent by push (spec §13): what a tap should open. Either field may be missing.
 *
 * ```kotlin
 * // FirebaseMessagingService / the launch intent's extras
 * UpdateNotification.fromData(remoteMessage.data)?.let { PlayStoreUrl.open(context, it.storeUrl) }
 * ```
 */
public data class UpdateNotification(val target: String? = null, val storeUrl: String? = null) {
    public companion object {
        private val STORE_URL = Regex("^(https:|itms-apps:|market:)", RegexOption.IGNORE_CASE)

        /** From FCM `data` (string values; `iauti` is a JSON string), or null when it is not a reminder. */
        public fun fromData(data: Map<String, String?>): UpdateNotification? =
            data["iauti"]?.let { parse("""{"iauti":${Json.encodeToString(JsonPrimitive.serializer(), JsonPrimitive(it))}}""") }

        /** From a whole payload as JSON text (`iauti` at the top or under `data`, object or string). */
        public fun parse(json: String): UpdateNotification? =
            runCatching { Json.parseToJsonElement(json) }.getOrNull()?.let(::parse)

        internal fun parse(payload: JsonElement): UpdateNotification? {
            if (payload !is JsonObject) return null
            var raw: JsonElement? = payload["iauti"] ?: (payload["data"] as? JsonObject)?.get("iauti")
            (raw as? JsonPrimitive)?.takeIf { it.isString }?.let { s ->
                raw = runCatching { Json.parseToJsonElement(s.content) }.getOrNull()
            }
            val p = raw as? JsonObject ?: return null
            if ((p["type"] as? JsonPrimitive)?.takeIf { it.isString }?.content != "update") return null
            fun str(key: String) = (p[key] as? JsonPrimitive)?.takeIf { it.isString }?.contentOrNull
            return UpdateNotification(
                target = str("target")?.takeIf { it.isNotEmpty() },
                storeUrl = str("storeUrl")?.takeIf { STORE_URL.containsMatchIn(it) },
            )
        }
    }
}
