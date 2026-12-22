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
import com.iautilabs.platform.IautiPlatform
import com.iautilabs.platform.ReportApp
import com.iautilabs.platform.SubmitResult
import kotlinx.coroutines.launch

/** The words the feedback form uses. Pass your own translations. */
public data class FeedbackFormStrings(
    val title: String = "Send feedback",
    val bug: String = "Problem",
    val idea: String = "Idea",
    val question: String = "Question",
    val praise: String = "Praise",
    val messagePlaceholder: String = "What happened?",
    val email: String = "Email",
    val emailOptional: String = "Email (optional)",
    val attachScreenshot: String = "Attach screenshot",
    val alsoSent: String = "Also sent",
    val send: String = "Send",
    val sent: String = "Thanks! We got it.",
    val queued: String = "Saved. It is sent when you are online.",
    val errorEmpty: String = "Please write a few words.",
    val errorTooLong: String = "That is too long.",
    val errorEmailRequired: String = "Please add your email.",
    val errorInvalidEmail: String = "That email does not look right.",
    val errorDisabled: String = "Feedback is turned off right now.",
    val errorNoSink: String = "Feedback is not set up in this build.",
) {
    /** The label for a manifest kind; unknown kinds show as they are. */
    public fun label(kind: String): String = when (kind) {
        "bug" -> bug
        "idea" -> idea
        "question" -> question
        "praise" -> praise
        else -> kind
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
 * optional screenshot, and everything else that will be sent, shown before sending. Sending goes
 * through `platform.feedback.submit`, so the offline queue and every installed sink apply.
 *
 * Take the screenshot before you show the form (`Screenshot.capture(activity)` from
 * `com.iautilabs.platform:android`) and pass it as [screenshot]. Shows nothing when the manifest
 * turns feedback off.
 *
 * @param onDone called once the report was sent or queued.
 */
@Composable
public fun FeedbackForm(
    platform: IautiPlatform,
    modifier: Modifier = Modifier,
    screenshot: Attachment? = null,
    strings: FeedbackFormStrings = FeedbackFormStrings(),
    onDone: (SubmitResult.Queued) -> Unit = {},
) {
    val config by platform.feedback.config.collectAsState()
    if (!config.enabled) return
    val kinds = config.kinds.ifEmpty { listOf("bug") }
    var kind by remember { mutableStateOf(kinds.first()) }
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
        Text(strings.title, style = MaterialTheme.typography.titleLarge)
        if (kinds.size > 1) {
            Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                for (k in kinds) {
                    FilterChip(
                        selected = k == kind,
                        onClick = { kind = k },
                        label = { Text(strings.label(k)) },
                        modifier = Modifier.testTag("platform-feedback-kind-$k"),
                    )
                }
            }
        }
        OutlinedTextField(
            value = message,
            onValueChange = { message = it },
            placeholder = { Text(strings.messagePlaceholder) },
            minLines = 4,
            modifier = Modifier.fillMaxWidth().testTag("platform-feedback-message"),
        )
        if (config.email != "hidden") {
            OutlinedTextField(
                value = email,
                onValueChange = { email = it },
                label = { Text(if (config.email == "required") strings.email else strings.emailOptional) },
                singleLine = true,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email),
                modifier = Modifier.fillMaxWidth().testTag("platform-feedback-email"),
            )
        }
        if (offersScreenshot) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(strings.attachScreenshot, Modifier.weight(1f))
                Switch(attach, { attach = it }, Modifier.testTag("platform-feedback-screenshot"))
            }
            val bitmap = remember(screenshot) {
                screenshot?.data?.let { data ->
                    runCatching {
                        val bytes = Base64.decode(data, Base64.DEFAULT)
                        BitmapFactory.decodeByteArray(bytes, 0, bytes.size)?.asImageBitmap()
                    }.getOrNull()
                }
            }
            if (attach && bitmap != null) {
                Image(bitmap, contentDescription = null, contentScale = ContentScale.Fit, modifier = Modifier.fillMaxWidth().heightIn(max = 180.dp))
            }
        }
        preview?.let { report ->
            Text(strings.alsoSent, style = MaterialTheme.typography.labelLarge)
            for ((k, v) in report.context.toSortedMap()) Text("$k: $v", style = MaterialTheme.typography.bodySmall)
            Text(appLine(report.app), style = MaterialTheme.typography.bodySmall)
        }
        error?.let {
            Text(strings.message(it), color = MaterialTheme.colorScheme.error, modifier = Modifier.testTag("platform-feedback-error"))
        }
        done?.let { Text(if (it.sent) strings.sent else strings.queued, modifier = Modifier.testTag("platform-feedback-done")) }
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
        ) { Text(strings.send) }
    }
}
