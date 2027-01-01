package com.iautilabs.platform.ui

import android.content.Context
import androidx.annotation.StringRes
import androidx.compose.runtime.Composable
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext

/*
 * The SDK's own UI text lives in res/values/strings.xml and values-de, -ro, -ru, named iauti_platform_*.
 * In the strings data classes an empty field means "the SDK's text in the current language";
 * any other value is the app's own text and wins.
 */

/** Looks up a string resource; a function so tests can resolve without an Android runtime. */
internal typealias Lookup = (Int) -> String

private fun String.or(@StringRes id: Int, lookup: Lookup): String = ifEmpty { lookup(id) }

internal fun FeedbackFormStrings.resolve(lookup: Lookup): FeedbackFormStrings = FeedbackFormStrings(
    title = title.or(R.string.iauti_platform_feedback_form_title, lookup),
    bug = bug.or(R.string.iauti_platform_feedback_form_bug, lookup),
    idea = idea.or(R.string.iauti_platform_feedback_form_idea, lookup),
    question = question.or(R.string.iauti_platform_feedback_form_question, lookup),
    praise = praise.or(R.string.iauti_platform_feedback_form_praise, lookup),
    messagePlaceholder = messagePlaceholder.or(R.string.iauti_platform_feedback_form_message_placeholder, lookup),
    email = email.or(R.string.iauti_platform_feedback_form_email, lookup),
    emailOptional = emailOptional.or(R.string.iauti_platform_feedback_form_email_optional, lookup),
    attachScreenshot = attachScreenshot.or(R.string.iauti_platform_feedback_form_attach_screenshot, lookup),
    removeScreenshot = removeScreenshot.or(R.string.iauti_platform_feedback_form_remove_screenshot, lookup),
    switchShake = switchShake.or(R.string.iauti_platform_feedback_form_switch_shake, lookup),
    switchScreenshot = switchScreenshot.or(R.string.iauti_platform_feedback_form_switch_screenshot, lookup),
    switchError = switchError.or(R.string.iauti_platform_feedback_form_switch_error, lookup),
    switchHint = switchHint.or(R.string.iauti_platform_feedback_form_switch_hint, lookup),
    alsoSent = alsoSent.or(R.string.iauti_platform_feedback_form_also_sent, lookup),
    send = send.or(R.string.iauti_platform_feedback_form_send, lookup),
    sent = sent.or(R.string.iauti_platform_feedback_form_sent, lookup),
    queued = queued.or(R.string.iauti_platform_feedback_form_queued, lookup),
    errorEmpty = errorEmpty.or(R.string.iauti_platform_feedback_form_error_empty, lookup),
    errorTooLong = errorTooLong.or(R.string.iauti_platform_feedback_form_error_too_long, lookup),
    errorEmailRequired = errorEmailRequired.or(R.string.iauti_platform_feedback_form_error_email_required, lookup),
    errorInvalidEmail = errorInvalidEmail.or(R.string.iauti_platform_feedback_form_error_invalid_email, lookup),
    errorDisabled = errorDisabled.or(R.string.iauti_platform_feedback_form_error_disabled, lookup),
    errorNoSink = errorNoSink.or(R.string.iauti_platform_feedback_form_error_no_sink, lookup),
)

internal fun FeedbackPromptStrings.resolve(lookup: Lookup): FeedbackPromptStrings = FeedbackPromptStrings(
    errorTitle = errorTitle.or(R.string.iauti_platform_feedback_prompt_error_title, lookup),
    errorMessage = errorMessage.or(R.string.iauti_platform_feedback_prompt_error_message, lookup),
    shakeTitle = shakeTitle.or(R.string.iauti_platform_feedback_prompt_shake_title, lookup),
    shakeMessage = shakeMessage.or(R.string.iauti_platform_feedback_prompt_shake_message, lookup),
    report = report.or(R.string.iauti_platform_feedback_prompt_report, lookup),
    notNow = notNow.or(R.string.iauti_platform_feedback_prompt_not_now, lookup),
)

internal fun UpdatePromptStrings.resolve(lookup: Lookup): UpdatePromptStrings = UpdatePromptStrings(
    recommendedTitle = recommendedTitle.or(R.string.iauti_platform_update_recommended_title, lookup),
    requiredTitle = requiredTitle.or(R.string.iauti_platform_update_required_title, lookup),
    blockedTitle = blockedTitle.or(R.string.iauti_platform_update_blocked_title, lookup),
    update = update.or(R.string.iauti_platform_update_update, lookup),
    later = later.or(R.string.iauti_platform_update_later, lookup),
    recommendedBody = recommendedBody.or(R.string.iauti_platform_update_recommended_body, lookup),
    requiredBody = requiredBody.or(R.string.iauti_platform_update_required_body, lookup),
    blockedBody = blockedBody.or(R.string.iauti_platform_update_blocked_body, lookup),
)

internal fun closeText(close: String, lookup: Lookup): String = close.or(R.string.iauti_platform_notices_close, lookup)

/** The current resources; re-read when the configuration (and so the language) changes. */
@Composable
@ReadOnlyComposable
private fun lookup(): Lookup {
    LocalConfiguration.current
    val resources = LocalContext.current.resources
    return resources::getString
}

/** Every field filled: the app's text where it set one, the SDK's in the current language elsewhere. */
@Composable
@ReadOnlyComposable
public fun FeedbackFormStrings.localized(): FeedbackFormStrings = resolve(lookup())

/** Every field filled: the app's text where it set one, the SDK's in the current language elsewhere. */
@Composable
@ReadOnlyComposable
public fun FeedbackPromptStrings.localized(): FeedbackPromptStrings = resolve(lookup())

/** Every field filled: the app's text where it set one, the SDK's in the current language elsewhere. */
@Composable
@ReadOnlyComposable
public fun UpdatePromptStrings.localized(): UpdatePromptStrings = resolve(lookup())

@Composable
@ReadOnlyComposable
internal fun localizedClose(close: String): String = closeText(close, lookup())

/** [localized] outside Compose: the SDK's text in [context]'s language where the app set none. */
public fun FeedbackFormStrings.localized(context: Context): FeedbackFormStrings = resolve(context::getString)

/** [localized] outside Compose: the SDK's text in [context]'s language where the app set none. */
public fun FeedbackPromptStrings.localized(context: Context): FeedbackPromptStrings = resolve(context::getString)

/** [localized] outside Compose: the SDK's text in [context]'s language where the app set none. */
public fun UpdatePromptStrings.localized(context: Context): UpdatePromptStrings = resolve(context::getString)
