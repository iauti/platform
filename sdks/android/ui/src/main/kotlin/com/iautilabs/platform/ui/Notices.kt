package com.iautilabs.platform.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.iautilabs.platform.IautiPlatform
import com.iautilabs.platform.Notice
import com.iautilabs.platform.NoticeStyle
import com.iautilabs.platform.TextFormat
import com.iautilabs.platform.pickText
import kotlinx.coroutines.launch

/**
 * Shows the active notices (spec §7) around [content]:
 *
 * - `banner`: cards above the content, with a close button when the notice is dismissible.
 * - `sheet`, plain text, dismissible: a system dialog.
 * - `sheet`, formatted text: a bottom sheet; not dismissible: a full-screen dialog.
 *
 * A notice's button opens its `url`. Closing a dismissible notice hides it for good.
 *
 * @param close the close button's text and accessibility label; empty (the default) uses the
 *   SDK's own ("Close" in the app's language).
 */
@Composable
public fun PlatformNotices(
    ops: IautiPlatform,
    modifier: Modifier = Modifier,
    close: String = "",
    content: @Composable () -> Unit,
) {
    Column(modifier) {
        PlatformNoticeBanners(ops, close = close)
        Box(Modifier.weight(1f)) { content() }
    }
    PlatformNoticeSheet(ops, close)
}

/** Just the banners, for layouts that place them themselves. */
@Composable
public fun PlatformNoticeBanners(ops: IautiPlatform, modifier: Modifier = Modifier, close: String = "") {
    val closeLabel = localizedClose(close)
    val notices by ops.notices.state.collectAsState()
    val banners = notices.filter { it.style == NoticeStyle.BANNER }
    if (banners.isEmpty()) return
    val scope = rememberCoroutineScope()
    Column(modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        for (notice in banners) {
            NoticeBanner(ops, notice, closeLabel) { scope.launch { ops.notices.dismiss(notice.id) } }
        }
    }
}

@Composable
private fun NoticeBanner(ops: IautiPlatform, notice: Notice, close: String, onClose: () -> Unit) {
    val text = pickText(notice.text, ops.info.locale)
    val uri = LocalUriHandler.current
    Card(Modifier.fillMaxWidth()) {
        Row(Modifier.padding(12.dp), verticalAlignment = Alignment.Top) {
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                text?.title?.let { Text(it, style = MaterialTheme.typography.titleSmall) }
                text?.body?.let { PlatformText(it, notice.format, style = MaterialTheme.typography.bodyMedium) }
                val url = notice.url
                val action = text?.action
                if (url != null && action != null) {
                    TextButton(onClick = { runCatching { uri.openUri(url) } }) { Text(action) }
                }
            }
            if (notice.dismissible) {
                TextButton(onClick = onClose, modifier = Modifier.semantics { contentDescription = close }) { Text("✕") }
            }
        }
    }
}

/** The first `sheet` notice, one at a time in manifest order. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
public fun PlatformNoticeSheet(ops: IautiPlatform, close: String = "") {
    val closeLabel = localizedClose(close)
    val notices by ops.notices.state.collectAsState()
    val notice = notices.firstOrNull { it.style == NoticeStyle.SHEET } ?: return
    val text = pickText(notice.text, ops.info.locale)
    val uri = LocalUriHandler.current
    val scope = rememberCoroutineScope()
    val dismiss: () -> Unit = { scope.launch { ops.notices.dismiss(notice.id) } }
    val url = notice.url
    val action = text?.action
    val open: (() -> Unit)? = if (url != null && action != null) ({ runCatching { uri.openUri(url) }; Unit }) else null

    when {
        !notice.dismissible -> Dialog(
            onDismissRequest = {},
            properties = DialogProperties(dismissOnBackPress = false, dismissOnClickOutside = false, usePlatformDefaultWidth = false),
        ) {
            Surface(Modifier.fillMaxSize()) {
                SheetBody(notice, text?.title, text?.body, action, open, null, Modifier.statusBarsPadding().navigationBarsPadding())
            }
        }
        notice.format == TextFormat.PLAIN -> AlertDialog(
            onDismissRequest = dismiss,
            title = text?.title?.let { { Text(it) } },
            text = text?.body?.let { { Text(it) } },
            confirmButton = { TextButton(onClick = dismiss) { Text(closeLabel) } },
            dismissButton = open?.let { { TextButton(onClick = it) { Text(action!!) } } },
        )
        else -> ModalBottomSheet(onDismissRequest = dismiss) {
            SheetBody(notice, text?.title, text?.body, action, open, closeLabel to dismiss, Modifier.navigationBarsPadding())
        }
    }
}

@Composable
private fun SheetBody(
    notice: Notice,
    title: String?,
    body: String?,
    action: String?,
    onAction: (() -> Unit)?,
    close: Pair<String, () -> Unit>?,
    modifier: Modifier,
) {
    Column(modifier.fillMaxWidth().padding(24.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
        title?.let { Text(it, style = MaterialTheme.typography.headlineSmall) }
        body?.let { MessageBody(it, notice.format) }
        if (onAction != null && action != null) {
            Button(onClick = onAction, modifier = Modifier.fillMaxWidth()) { Text(action) }
        }
        close?.let { (label, onClose) -> TextButton(onClick = onClose, modifier = Modifier.fillMaxWidth()) { Text(label) } }
    }
}
