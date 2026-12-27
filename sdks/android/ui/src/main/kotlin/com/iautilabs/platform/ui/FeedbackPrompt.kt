package com.iautilabs.platform.ui

import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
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
import com.iautilabs.platform.IautiPlatform
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/**
 * The words the feedback prompt uses. An empty field (the default) shows the SDK's own text in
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
 * Asks "Something went wrong — report it?" after an error and "Report a problem?" after a shake
 * (spec §9.1), and opens [FeedbackForm] in a dialog on "Report". The report carries the prompt
 * (`trigger`, `error.name`, `sentry.event`); "Not now" or closing the form forgets it. Put it once
 * near the root of your UI.
 *
 * While it is in the composition it collects `feedback.prompt`, so an installed shake source
 * (`AccelerometerShake`) listens when the manifest sets `feedback.shake`. Errors come from
 * `feedback.reportError` or `sentryPlugin(promptOnError = …)`.
 *
 * @param screenshot takes the screenshot when the user taps "Report", before the form covers the
 *   screen, e.g. `{ Screenshot.capture(activity) }` from `com.iautilabs.platform:android`.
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
    var reporting by remember { mutableStateOf(false) }
    var shot by remember { mutableStateOf<Attachment?>(null) }
    val scope = rememberCoroutineScope()

    if (reporting) {
        val close = {
            reporting = false
            shot = null
            ops.feedback.dismissPrompt() // a sent report already cleared it
        }
        Dialog(onDismissRequest = close) {
            Surface(shape = MaterialTheme.shapes.large) {
                FeedbackForm(ops, screenshot = shot, strings = form) {
                    scope.launch {
                        delay(900)
                        close()
                    }
                }
            }
        }
        return
    }
    val current = prompt ?: return
    AlertDialog(
        onDismissRequest = { ops.feedback.dismissPrompt() },
        title = { Text(words.title(current)) },
        text = { Text(words.message(current)) },
        confirmButton = {
            TextButton(
                onClick = {
                    shot = if (ops.feedback.config.value.screenshot) runCatching(screenshot).getOrNull() else null
                    reporting = true
                },
                modifier = Modifier.testTag("platform-feedback-prompt-report"),
            ) { Text(words.report) }
        },
        dismissButton = { TextButton(onClick = { ops.feedback.dismissPrompt() }) { Text(words.notNow) } },
    )
}
