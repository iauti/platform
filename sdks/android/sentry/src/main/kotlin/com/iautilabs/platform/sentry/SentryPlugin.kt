package com.iautilabs.platform.sentry

import com.iautilabs.platform.CapturedError
import com.iautilabs.platform.ErrorSource
import com.iautilabs.platform.FeedbackReport
import com.iautilabs.platform.FeedbackSink
import com.iautilabs.platform.Hooks
import com.iautilabs.platform.Plugin
import com.iautilabs.platform.SinkResult

/**
 * Glue between IAUTI Platform and Sentry without a dependency on io.sentry: you pass the three Sentry
 * calls in, so any Sentry SDK version works.
 *
 * - tags `platform.rule`, `platform.outcome` and `platform.manifest` on every update outcome, so a crash
 *   shows which rule the user was under;
 * - adds `sentry.event` (the last event id) to each report's context, shown to the user first;
 * - with [captureFeedback], mirrors every report into Sentry User Feedback as a non-primary sink;
 * - with [promptOnError], every error Sentry captures may raise a feedback prompt (manifest
 *   `feedback.onError`), and the report links to that event (see [SentryErrors]).
 *
 * ```
 * sentryPlugin(
 *     setTag = Sentry::setTag,
 *     lastEventId = { Sentry.getLastEventId().toString().takeIf { it != SentryId.EMPTY_ID.toString() } },
 * )
 * ```
 */
public fun sentryPlugin(
    setTag: (key: String, value: String) -> Unit,
    lastEventId: () -> String?,
    captureFeedback: ((message: String, email: String?, context: Map<String, String>) -> Unit)? = null,
    promptOnError: SentryErrors? = null,
): Plugin = Plugin(
    name = "sentry",
    hooks = Hooks(
        onUpdateOutcome = { event ->
            setTag("platform.outcome", event.result.outcome.wire)
            setTag("platform.rule", event.result.ruleId ?: "none")
            setTag("platform.manifest", event.manifestVersion?.toString() ?: "none")
        },
    ),
    reportContext = {
        lastEventId()?.takeIf { it.isNotBlank() }?.let { mapOf("sentry.event" to it) } ?: emptyMap()
    },
    feedbackSinks = listOfNotNull(captureFeedback?.let { SentryFeedbackSink(it) }),
    errorSource = promptOnError,
)

/**
 * Sentry's captured errors as an [ErrorSource], for `sentryPlugin(promptOnError = …)`. Call [forward]
 * from sentry-android's `beforeSend` and return the event unchanged:
 *
 * ```
 * val sentryErrors = SentryErrors()
 * SentryAndroid.init(context) { options ->
 *     options.beforeSend = SentryOptions.BeforeSendCallback { event, _ ->
 *         sentryErrors.forward(
 *             eventId = event.eventId.toString(),
 *             exceptionType = event.exceptions?.lastOrNull()?.type,
 *             isError = event.level == SentryLevel.ERROR || event.level == SentryLevel.FATAL,
 *         )
 *         event
 *     }
 * }
 * ```
 *
 * Only the exception's type and the event id are passed on, never the message. Nothing [forward]
 * calls can throw into Sentry's pipeline.
 */
public class SentryErrors : ErrorSource {
    override val name: String = "sentry"
    private val listeners = java.util.concurrent.CopyOnWriteArrayList<(CapturedError) -> Unit>()

    /**
     * Safe from any thread. Ignores events that are neither an exception nor an error-level message.
     * Sentry lists chained exceptions with the thrown one last, so pass the last type.
     */
    public fun forward(eventId: String?, exceptionType: String?, isError: Boolean = true) {
        val error = capturedError(eventId, exceptionType, isError) ?: return
        for (listener in listeners) {
            try {
                listener(error)
            } catch (_: Throwable) {
                // Never affect the event.
            }
        }
    }

    override fun onError(listener: (CapturedError) -> Unit): AutoCloseable {
        listeners += listener
        return AutoCloseable { listeners -= listener }
    }

    public companion object {
        /** What [forward] passes on, or null when the event is not an error. */
        public fun capturedError(eventId: String?, exceptionType: String?, isError: Boolean): CapturedError? {
            if (exceptionType == null && !isError) return null
            return CapturedError(exceptionType, eventId?.takeIf { it.isNotBlank() })
        }
    }
}

/** Mirrors a report into Sentry User Feedback. Text only: attachments stay with the primary sink. */
public class SentryFeedbackSink(
    private val capture: (message: String, email: String?, context: Map<String, String>) -> Unit,
) : FeedbackSink {
    override val name: String = "sentry"
    override val acceptsAttachments: Boolean = false

    override suspend fun submit(report: FeedbackReport): SinkResult {
        capture(report.message, report.email, report.context + ("platform.report" to report.id) + ("platform.kind" to report.kind))
        return SinkResult(reference = report.context["sentry.event"])
    }
}
