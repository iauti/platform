package com.iautilabs.platform.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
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
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.iautilabs.platform.IautiPlatform
import com.iautilabs.platform.Outcome
import com.iautilabs.platform.TextFormat
import com.iautilabs.platform.pickText
import com.iautilabs.platform.updatePromptKey
import kotlinx.coroutines.launch

/**
 * The words the update prompt uses when the manifest gives none. An empty field (the default) shows the SDK's own text in
 * the app's language (en, de, ro, ru, from the module's `strings.xml`); set a field to use your
 * own text. [localized] fills the empty fields.
 */
public data class UpdatePromptStrings(
    val recommendedTitle: String = "",
    val requiredTitle: String = "",
    val blockedTitle: String = "",
    val update: String = "",
    val later: String = "",
)

internal data class UpdateContent(
    val title: String,
    val body: String?,
    val format: TextFormat,
    val action: String,
    val later: String?,
)

/**
 * Shows the update decision (spec §6). Put it once near the root of your UI.
 *
 * - `recommended`, plain text: a system dialog with Update and Later.
 * - `recommended`, formatted text: a bottom sheet with the rendered message.
 * - `required` and `block`: a full-screen dialog that cannot be dismissed, whatever the format.
 *
 * Later (or dismissing the dialog or sheet) calls `ops.updates.dismiss()`. Update opens the
 * manifest's link, or this app's Google Play page when the manifest has no `storeUrl`.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
public fun PlatformUpdatePrompt(ops: IautiPlatform, strings: UpdatePromptStrings = UpdatePromptStrings()) {
    val words = strings.localized()
    val update by ops.updates.state.collectAsState()
    val settled by ops.updates.settled.collectAsState()
    val uri = LocalUriHandler.current
    val packageName = LocalContext.current.packageName
    val scope = rememberCoroutineScope()
    // Update was tapped on this prompt (spec §6.1 key): not again until it changes or the next launch.
    var handledKey by remember { mutableStateOf<String?>(null) }
    val promptKey = updatePromptKey(update)

    val mandatory = update.outcome == Outcome.REQUIRED || update.outcome == Outcome.BLOCK
    val recommended = update.outcome == Outcome.RECOMMENDED && settled && (handledKey == null || handledKey != promptKey)
    if (!mandatory && !recommended) return

    val text = pickText(update.message, ops.info.locale)
    val content = UpdateContent(
        title = text?.title ?: when (update.outcome) {
            Outcome.BLOCK -> words.blockedTitle
            Outcome.REQUIRED -> words.requiredTitle
            else -> words.recommendedTitle
        },
        body = text?.body,
        format = update.format ?: TextFormat.PLAIN,
        action = text?.action ?: words.update,
        later = if (mandatory) null else words.later,
    )
    val openStore = {
        if (recommended) handledKey = promptKey
        // The first link something on the device can open: the manifest's, else this app's Play page.
        storeLinks(update.url ?: update.storeUrl, packageName).firstOrNull { runCatching { uri.openUri(it) }.isSuccess }
        Unit
    }
    val later: () -> Unit = { scope.launch { ops.updates.dismiss() } }

    when {
        mandatory -> Dialog(
            onDismissRequest = {},
            properties = DialogProperties(dismissOnBackPress = false, dismissOnClickOutside = false, usePlatformDefaultWidth = false),
        ) {
            Surface(Modifier.fillMaxSize()) {
                PromptBody(content, openStore, null, Modifier.statusBarsPadding().navigationBarsPadding())
            }
        }
        content.format == TextFormat.PLAIN -> AlertDialog(
            onDismissRequest = later,
            title = { Text(content.title) },
            text = content.body?.let { body -> { Text(body) } },
            confirmButton = { TextButton(onClick = openStore) { Text(content.action) } },
            dismissButton = { TextButton(onClick = later) { Text(words.later) } },
        )
        else -> ModalBottomSheet(onDismissRequest = later) {
            PromptBody(content, openStore, later, Modifier.navigationBarsPadding())
        }
    }
}

/**
 * The links Update tries, in order. The manifest's link (the rule's `url` or the platform's
 * `storeUrl`) when there is one; without it, this app's page in the Play app, then on the web.
 */
internal fun storeLinks(manifestUrl: String?, packageName: String): List<String> =
    if (!manifestUrl.isNullOrBlank()) listOf(manifestUrl)
    else listOf(
        "market://details?id=$packageName",
        "https://play.google.com/store/apps/details?id=$packageName",
    )

@Composable
internal fun PromptBody(content: UpdateContent, onUpdate: () -> Unit, onLater: (() -> Unit)?, modifier: Modifier = Modifier) {
    Column(modifier.fillMaxWidth().padding(24.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
        Text(content.title, style = MaterialTheme.typography.headlineSmall)
        content.body?.let { MessageBody(it, content.format) }
        Button(onClick = onUpdate, modifier = Modifier.fillMaxWidth()) { Text(content.action) }
        if (onLater != null && content.later != null) {
            TextButton(onClick = onLater, modifier = Modifier.fillMaxWidth()) { Text(content.later) }
        }
    }
}

@Composable
internal fun ColumnScope.MessageBody(body: String, format: TextFormat) {
    Column(Modifier.weight(1f, fill = false).verticalScroll(rememberScrollState())) {
        PlatformText(body, format, style = MaterialTheme.typography.bodyLarge)
    }
}
