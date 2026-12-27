package com.iautilabs.platform

/**
 * A moment to offer the feedback form (spec §9.1): the user shook the device, or an error happened.
 * The app shows its own "Something went wrong. Tell us what happened?" and opens the form; a report
 * sent while the prompt is up carries it as context (`trigger`, `error.name`, `sentry.event`).
 */
public data class FeedbackPrompt(
    val trigger: Trigger,
    /** When it was raised (ms). */
    val at: Long,
    /** The error tracker's event id (Sentry), when there is one. */
    val eventId: String? = null,
    /** The error's type, e.g. `IllegalStateException`. Never its message. */
    val errorName: String? = null,
    /** Who reported the error: `sentry`, or what the app passed. */
    val source: String? = null,
) {
    public enum class Trigger(public val wire: String) { SHAKE("shake"), ERROR("error") }

    /** What a report sent while this prompt is up gets in its context. */
    public val context: Map<String, String>
        get() = buildMap {
            put("trigger", trigger.wire)
            errorName?.let { put("error.name", it) }
            source?.let { put("error.source", it) }
            eventId?.let { put("sentry.event", it) }
        }
}

/** Spec §9.1: identifier-like values only. Anything else may be a message and is dropped. */
internal object PromptFilter {
    private val ERROR_NAME = Regex("^[A-Za-z_$][A-Za-z0-9_$.]{0,63}$")
    private val TOKEN = Regex("^[A-Za-z0-9_.:-]{1,64}$")

    fun errorName(value: String?): String? = value?.takeIf { ERROR_NAME.matches(it) }
    fun token(value: String?): String? = value?.takeIf { TOKEN.matches(it) }

    /** The thrown type's simple name, e.g. `IOException`; null for anonymous classes. */
    fun nameOf(error: Throwable): String? = error.javaClass.simpleName.takeIf { it.isNotEmpty() }
}
