package com.iautilabs.platform.ui

import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.window.Dialog
import com.iautilabs.platform.Attachment
import com.iautilabs.platform.FeedbackPrompt
import com.iautilabs.platform.FeedbackScreenshotMode
import com.iautilabs.platform.IautiPlatform
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/**
 * The words the feedback prompt uses (a screenshot prompt asks like a shake). An empty field (the default) shows the SDK's own text in
 * the app's language (en, de, ro, ru, from the module's `strings.xml`); set a field to use your
 * own text. [localized] fills the empty fields.
 */
public data class FeedbackPromptStrings(
    val errorTitle: String = "",
    val errorMessage: String = "",
    val shakeTitle: String = "",
    val shakeMessage: String = "",
    val report: String = "",
    val notNow: String = "",
) {
    public fun title(prompt: FeedbackPrompt): String =
        if (prompt.trigger == FeedbackPrompt.Trigger.ERROR) errorTitle else shakeTitle

    public fun message(prompt: FeedbackPrompt): String =
        if (prompt.trigger == FeedbackPrompt.Trigger.ERROR) errorMessage else shakeMessage
}

/**
 * Handles feedback prompts (spec §9.1). For `action: ask` it asks "Something went wrong — report
 * it?" after an error and "Report a problem?" after a shake or a screenshot, and opens
 * [FeedbackForm] in a dialog on "Report"; for `action: form` it opens the form straight away. The
 * form starts on the prompt's kind and shows a screenshot captured when the trigger fired
 * (`screenshot: attach`) with a button to remove it, and the user's trigger switches. The report
 * carries the prompt (`trigger`, `error.name`, `sentry.event`); "Not now" or closing the form
 * forgets it. Put it once near the root of your UI.
 *
 * While it is in the composition it collects `feedback.prompt`, so an installed shake source
 * (`AccelerometerShake`) and screenshot source (`SystemScreenshots`) listen while those triggers
 * are on. Errors come from `feedback.reportError` or `sentryPlugin(promptOnError = …)`. Install
 * `ActivityScreenCapture` for `screenshot: attach`.
 *
 * @param screenshot takes the screenshot for `screenshot: offer` when the form opens, before it
 *   covers the screen, e.g. `{ Screenshot.capture(activity) }` from `com.iautilabs.platform:android`.
 */
@Composable
public fun PlatformFeedbackPrompt(
    ops: IautiPlatform,
    strings: FeedbackPromptStrings = FeedbackPromptStrings(),
    form: FeedbackFormStrings = FeedbackFormStrings(),
    screenshot: () -> Attachment? = { null },
) {
    val words = strings.localized()
    val prompt by ops.feedback.prompt.collectAsState()
    var reporting by remember { mutableStateOf<FeedbackPrompt?>(null) }
    var shot by remember { mutableStateOf<Attachment?>(null) }
    val scope = rememberCoroutineScope()

    fun open(p: FeedbackPrompt) {
        shot = when {
            !ops.feedback.config.value.screenshot -> null
            p.screenshotMode == FeedbackScreenshotMode.ATTACH -> p.screenshot
            p.screenshotMode == FeedbackScreenshotMode.OFF -> null
            else -> runCatching(screenshot).getOrNull()
        }
        reporting = p
    }

    // `form`: no question, straight to the form (its screenshot, if any, was taken already).
    LaunchedEffect(prompt) {
        val p = prompt
        if (p != null && p.action == FeedbackPrompt.Action.FORM && reporting == null) open(p)
    }

    reporting?.let { current ->
        val close = {
            reporting = null
            shot = null
            ops.feedback.dismissPrompt() // a sent report already cleared it
        }
        Dialog(onDismissRequest = close) {
            Surface(shape = MaterialTheme.shapes.large) {
                FeedbackForm(ops, screenshot = shot, strings = form, initialKind = current.kind) {
                    scope.launch {
                        delay(900)
                        close()
                    }
                }
            }
        }
        return
    }
    val current = prompt?.takeIf { it.action == FeedbackPrompt.Action.ASK } ?: return
    AlertDialog(
        onDismissRequest = { ops.feedback.dismissPrompt() },
        title = { Text(words.title(current)) },
        text = { Text(words.message(current)) },
        confirmButton = {
            TextButton(
                onClick = { open(current) },
                modifier = Modifier.testTag("platform-feedback-prompt-report"),
            ) { Text(words.report) }
        },
        dismissButton = { TextButton(onClick = { ops.feedback.dismissPrompt() }) { Text(words.notNow) } },
    )
}
