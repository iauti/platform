package com.iautilabs.platform.sentry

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
 * - with [captureFeedback], mirrors every report into Sentry User Feedback as a non-primary sink.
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
)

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
