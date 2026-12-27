package com.iautilabs.platform.ui

import android.graphics.BitmapFactory
import android.util.Base64
import androidx.compose.foundation.Image
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.FilterChip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Switch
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
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.iautilabs.platform.Attachment
import com.iautilabs.platform.FeedbackDraft
import com.iautilabs.platform.FeedbackError
import com.iautilabs.platform.FeedbackReport
import com.iautilabs.platform.FeedbackTrigger
import com.iautilabs.platform.IautiPlatform
import com.iautilabs.platform.ReportApp
import com.iautilabs.platform.SubmitResult
import kotlinx.coroutines.launch

/**
 * The words the feedback form uses. An empty field (the default) shows the SDK's own text in
 * the app's language (en, de, ro, ru, from the module's `strings.xml`); set a field to use your
 * own text. [localized] fills the empty fields.
 */
public data class FeedbackFormStrings(
    val title: String = "",
    val bug: String = "",
    val idea: String = "",
    val question: String = "",
    val praise: String = "",
    val messagePlaceholder: String = "",
    val email: String = "",
    val emailOptional: String = "",
    val attachScreenshot: String = "",
    val removeScreenshot: String = "",
    val switchShake: String = "",
    val switchScreenshot: String = "",
    val switchError: String = "",
    val switchHint: String = "",
    val alsoSent: String = "",
    val send: String = "",
    val sent: String = "",
    val queued: String = "",
    val errorEmpty: String = "",
    val errorTooLong: String = "",
    val errorEmailRequired: String = "",
    val errorInvalidEmail: String = "",
    val errorDisabled: String = "",
    val errorNoSink: String = "",
) {
    /** The label for a manifest kind; unknown kinds show as they are. */
    public fun label(kind: String): String = when (kind) {
        "bug" -> bug
        "idea" -> idea
        "question" -> question
        "praise" -> praise
        else -> kind
    }

    /** The label of the user's switch for a trigger ("Shake to report a problem"). */
    public fun switchLabel(trigger: FeedbackTrigger): String = when (trigger) {
        FeedbackTrigger.SHAKE -> switchShake
        FeedbackTrigger.SCREENSHOT -> switchScreenshot
        FeedbackTrigger.ERROR -> switchError
    }

    public fun message(error: FeedbackError): String = when (error) {
        FeedbackError.EMPTY -> errorEmpty
        FeedbackError.TOO_LONG -> errorTooLong
        FeedbackError.EMAIL_REQUIRED -> errorEmailRequired
        FeedbackError.INVALID_EMAIL -> errorInvalidEmail
        FeedbackError.DISABLED -> errorDisabled
        FeedbackError.NO_SINK -> errorNoSink
    }
}

/** "suitcase 1.2.0 (41), android 15, de-AT": the app line of the preview. */
internal fun appLine(app: ReportApp): String = buildString {
    append("${app.id} ${app.version}")
    app.build?.let { append(" ($it)") }
    append(", ${app.platform}")
    app.osVersion?.let { append(" $it") }
    app.locale?.let { append(", $it") }
}

/**
 * A ready-made feedback form (spec §9): kind, message, email as the manifest asks for it, an
 * optional screenshot (a thumbnail the user can remove), the user's trigger switches ("Shake to
 * report a problem", spec §9.1), and everything else that will be sent, shown before sending.
 * Sending goes through `platform.feedback.submit`, so the offline queue and every installed sink
 * apply.
 *
 * Take the screenshot before you show the form (`Screenshot.capture(activity)` from
 * `com.iautilabs.platform:android`, or a prompt's `screenshot`) and pass it as [screenshot]. Shows
 * nothing when the manifest turns feedback off.
 *
 * @param initialKind the kind the form starts on, e.g. the prompt's `kind`.
 * @param onDone called once the report was sent or queued.
 */
@Composable
public fun FeedbackForm(
    platform: IautiPlatform,
    modifier: Modifier = Modifier,
    screenshot: Attachment? = null,
    strings: FeedbackFormStrings = FeedbackFormStrings(),
    initialKind: String? = null,
    onDone: (SubmitResult.Queued) -> Unit = {},
) {
    val words = strings.localized()
    val config by platform.feedback.config.collectAsState()
    val switches by platform.feedback.switches.collectAsState()
    if (!config.enabled) return
    val kinds = config.kinds.ifEmpty { listOf("bug") }
    var kind by remember { mutableStateOf(initialKind?.takeIf { it in kinds } ?: kinds.first()) }
    if (kind !in kinds) kind = kinds.first()
    var message by remember { mutableStateOf("") }
    var email by remember { mutableStateOf("") }
    var attach by remember { mutableStateOf(true) }
    var preview by remember { mutableStateOf<FeedbackReport?>(null) }
    var error by remember { mutableStateOf<FeedbackError?>(null) }
    var done by remember { mutableStateOf<SubmitResult.Queued?>(null) }
    var sending by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    val offersScreenshot = screenshot != null && config.screenshot

    fun draft() = FeedbackDraft(
        message = message,
        kind = kind,
        email = if (config.email == "hidden") null else email.ifBlank { null },
        attachments = if (offersScreenshot && attach) listOfNotNull(screenshot) else emptyList(),
    )

    LaunchedEffect(kind) { preview = platform.feedback.preview(draft()) }

    Column(
        modifier.verticalScroll(rememberScrollState()).padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Text(words.title, style = MaterialTheme.typography.titleLarge)
        if (kinds.size > 1) {
            Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                for (k in kinds) {
                    FilterChip(
                        selected = k == kind,
                        onClick = { kind = k },
                        label = { Text(words.label(k)) },
                        modifier = Modifier.testTag("platform-feedback-kind-$k"),
                    )
                }
            }
        }
        OutlinedTextField(
            value = message,
            onValueChange = { message = it },
            placeholder = { Text(words.messagePlaceholder) },
            minLines = 4,
            modifier = Modifier.fillMaxWidth().testTag("platform-feedback-message"),
        )
        if (config.email != "hidden") {
            OutlinedTextField(
                value = email,
                onValueChange = { email = it },
                label = { Text(if (config.email == "required") words.email else words.emailOptional) },
                singleLine = true,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email),
                modifier = Modifier.fillMaxWidth().testTag("platform-feedback-email"),
            )
        }
        if (offersScreenshot) {
            val bitmap = remember(screenshot) {
                screenshot?.data?.let { data ->
                    runCatching {
                        val bytes = Base64.decode(data, Base64.DEFAULT)
                        BitmapFactory.decodeByteArray(bytes, 0, bytes.size)?.asImageBitmap()
                    }.getOrNull()
                }
            }
            if (attach) {
                if (bitmap != null) {
                    Image(
                        bitmap, contentDescription = null, contentScale = ContentScale.Fit,
                        modifier = Modifier.fillMaxWidth().heightIn(max = 180.dp).testTag("platform-feedback-screenshot-image"),
                    )
                }
                TextButton(onClick = { attach = false }, modifier = Modifier.testTag("platform-feedback-screenshot-remove")) {
                    Text(words.removeScreenshot, color = MaterialTheme.colorScheme.error)
                }
            } else {
                TextButton(onClick = { attach = true }, modifier = Modifier.testTag("platform-feedback-screenshot")) {
                    Text(words.attachScreenshot)
                }
            }
        }
        if (switches.isNotEmpty()) {
            for (item in switches) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(words.switchLabel(item.trigger), Modifier.weight(1f))
                    Switch(
                        item.on,
                        { platform.feedback.setTriggerEnabled(item.trigger, it) },
                        Modifier.testTag("platform-feedback-switch-${item.trigger.wire}"),
                    )
                }
            }
            Text(words.switchHint, style = MaterialTheme.typography.bodySmall)
        }
        preview?.let { report ->
            Text(words.alsoSent, style = MaterialTheme.typography.labelLarge)
            for ((k, v) in report.context.toSortedMap()) Text("$k: $v", style = MaterialTheme.typography.bodySmall)
            Text(appLine(report.app), style = MaterialTheme.typography.bodySmall)
        }
        error?.let {
            Text(words.message(it), color = MaterialTheme.colorScheme.error, modifier = Modifier.testTag("platform-feedback-error"))
        }
        done?.let { Text(if (it.sent) words.sent else words.queued, modifier = Modifier.testTag("platform-feedback-done")) }
        Button(
            onClick = {
                error = null
                sending = true
                scope.launch {
                    when (val result = platform.feedback.submit(draft())) {
                        is SubmitResult.Invalid -> error = result.error
                        is SubmitResult.Queued -> {
                            done = result
                            onDone(result)
                        }
                    }
                    sending = false
                }
            },
            enabled = !sending && done == null,
            modifier = Modifier.fillMaxWidth().testTag("platform-feedback-send"),
        ) { Text(words.send) }
    }
}
