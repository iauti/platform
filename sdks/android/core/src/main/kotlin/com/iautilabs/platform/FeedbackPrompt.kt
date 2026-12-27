package com.iautilabs.platform

/** What raises a feedback prompt (spec §9.1). `entries` is in spec order. */
public typealias FeedbackTrigger = FeedbackPrompt.Trigger

/**
 * A moment to offer the feedback form (spec §9.1): the user shook the device, took a screenshot,
 * or an error happened. For [Action.ASK] the app asks first ("Something went wrong. Tell us what
 * happened?"); for [Action.FORM] it opens the form straight away. A report sent while the prompt is
 * up carries it as context (`trigger`, `error.name`, `sentry.event`).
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
    /** [Action.ASK]: ask first; [Action.FORM]: open the feedback form directly. */
    val action: Action = Action.ASK,
    /** The kind the form starts on, when the manifest sets one for this trigger. */
    val kind: String? = null,
    /**
     * The screen captured when the trigger fired (`screenshot: attach`). Pre-attach it and let the
     * user remove it; it is sent only if it is in the draft the user sends.
     */
    val screenshot: Attachment? = null,
    /** How the form treats screenshots for this trigger. */
    val screenshotMode: FeedbackScreenshotMode = FeedbackScreenshotMode.OFFER,
) {
    public enum class Trigger(public val wire: String) {
        SHAKE("shake"), ERROR("error"), SCREENSHOT("screenshot");

        public companion object {
            public fun fromWire(value: String?): Trigger? = entries.firstOrNull { it.wire == value }
        }
    }

    public enum class Action(public val wire: String) { ASK("ask"), FORM("form") }

    /** What a report sent while this prompt is up gets in its context. */
    public val context: Map<String, String>
        get() = buildMap {
            put("trigger", trigger.wire)
            errorName?.let { put("error.name", it) }
            source?.let { put("error.source", it) }
            eventId?.let { put("sentry.event", it) }
        }
}

/** A switch the user can flip on their device ("Shake to report a problem"), spec §9.1. */
public data class FeedbackTriggerSwitch(val trigger: FeedbackTrigger, val on: Boolean)

/** Spec §9.1: identifier-like values only. Anything else may be a message and is dropped. */
internal object PromptFilter {
    private val ERROR_NAME = Regex("^[A-Za-z_$][A-Za-z0-9_$.]{0,63}$")
    private val TOKEN = Regex("^[A-Za-z0-9_.:-]{1,64}$")

    fun errorName(value: String?): String? = value?.takeIf { ERROR_NAME.matches(it) }
    fun token(value: String?): String? = value?.takeIf { TOKEN.matches(it) }

    /** The thrown type's simple name, e.g. `IOException`; null for anonymous classes. */
    fun nameOf(error: Throwable): String? = error.javaClass.simpleName.takeIf { it.isNotEmpty() }
}
