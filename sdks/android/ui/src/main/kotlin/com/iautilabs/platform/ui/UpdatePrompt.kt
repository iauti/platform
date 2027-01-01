package com.iautilabs.platform.ui

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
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
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.painter.BitmapPainter
import androidx.compose.ui.graphics.painter.Painter
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.iautilabs.platform.IautiPlatform
import com.iautilabs.platform.Outcome
import com.iautilabs.platform.Text as MessageText
import com.iautilabs.platform.TextFormat
import com.iautilabs.platform.pickText
import com.iautilabs.platform.updatePromptKey
import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.runInterruptible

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
    /** Shown under the SDK's own title when the manifest gives no title and no body (spec §6.0). */
    val recommendedBody: String = "",
    val requiredBody: String = "",
    val blockedBody: String = "",
)

internal data class UpdateContent(
    val title: String,
    val body: String?,
    val format: TextFormat,
    val action: String,
    val later: String?,
)

/**
 * What one prompt says (spec §6.0), or `null` when [outcome] shows no prompt. With no title and no
 * body in the manifest, the SDK's own title and body for the outcome say why (plain text); a
 * manifest title without a body shows no body; a manifest body keeps its [format].
 */
internal fun updateContent(outcome: Outcome, text: MessageText?, format: TextFormat?, words: UpdatePromptStrings): UpdateContent? {
    val (ownTitle, ownBody) = when (outcome) {
        Outcome.BLOCK -> words.blockedTitle to words.blockedBody
        Outcome.REQUIRED -> words.requiredTitle to words.requiredBody
        Outcome.RECOMMENDED -> words.recommendedTitle to words.recommendedBody
        else -> return null
    }
    val title = text?.title?.takeIf { it.isNotEmpty() }
    val body = text?.body?.takeIf { it.isNotEmpty() }
    val bare = title == null && body == null
    return UpdateContent(
        title = title ?: ownTitle,
        body = body ?: if (bare) ownBody.takeIf { it.isNotEmpty() } else null,
        format = if (body != null) format ?: TextFormat.PLAIN else TextFormat.PLAIN,
        action = text?.action ?: words.update,
        later = if (outcome == Outcome.RECOMMENDED) words.later else null,
    )
}

/**
 * Shows the update decision (spec §6). Put it once near the root of your UI.
 *
 * - `recommended`, plain text: a dialog with Update and Later.
 * - `recommended`, formatted text: a bottom sheet with the rendered message.
 * - `required` and `block`: a full-screen dialog that cannot be dismissed, whatever the format.
 *
 * The screen (spec §6.0): an optional image above the title (the manifest's `image`, else [image]),
 * the title, the message and the buttons. The manifest's image loads in the background: the prompt
 * shows at once without it, and a failed load leaves it out. With no title and no body in the
 * manifest, the SDK's own title and body for the outcome explain why.
 *
 * Later (or dismissing the dialog or sheet) calls `ops.updates.dismiss()`. Update opens the
 * manifest's link, or this app's Google Play page when the manifest has no `storeUrl`.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
public fun PlatformUpdatePrompt(
    ops: IautiPlatform,
    strings: UpdatePromptStrings = UpdatePromptStrings(),
    /** An image above the title, for when the manifest sets none; the manifest's `image` wins. */
    image: Painter? = null,
) {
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

    val content = updateContent(update.outcome, pickText(update.message, ops.info.locale), update.format, words) ?: return
    // The manifest's image wins over the app's; while it loads, or when it fails, there is none.
    val manifestImage = update.image
    val painter = if (manifestImage != null) rememberRemoteImage(manifestImage) else image
    val hasImage = manifestImage != null || image != null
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
                PromptBody(content, openStore, null, Modifier.statusBarsPadding().navigationBarsPadding(), painter)
            }
        }
        // A system-style alert has no room for an image: with one, the SDK's own dialog (spec §6.0).
        content.format == TextFormat.PLAIN && hasImage -> Dialog(onDismissRequest = later) {
            Surface(shape = MaterialTheme.shapes.extraLarge, tonalElevation = 6.dp) {
                PromptBody(content, openStore, later, image = painter)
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
            PromptBody(content, openStore, later, Modifier.navigationBarsPadding(), painter)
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
internal fun PromptBody(
    content: UpdateContent,
    onUpdate: () -> Unit,
    onLater: (() -> Unit)?,
    modifier: Modifier = Modifier,
    image: Painter? = null,
) {
    Column(modifier.fillMaxWidth().padding(24.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
        if (image != null) {
            // Decoration (spec §6.0): fitted, at most 180 dp high, never cropped, hidden from screen readers.
            Image(
                painter = image,
                contentDescription = null,
                contentScale = ContentScale.Fit,
                modifier = Modifier.fillMaxWidth().heightIn(max = 180.dp),
            )
        }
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

/** The last image loaded, so the prompt showing again does not download it again. */
@Volatile
private var lastImage: Pair<String, ImageBitmap>? = null

/** [url] loaded in the background; `null` while it loads and when it fails. */
@Composable
private fun rememberRemoteImage(url: String): Painter? {
    val bitmap by produceState(lastImage?.takeIf { it.first == url }?.second, url) {
        if (value != null) return@produceState
        val loaded = runCatching { runInterruptible(Dispatchers.IO) { downloadImage(url) } }.getOrNull()?.asImageBitmap()
        if (loaded != null) lastImage = url to loaded
        value = loaded
    }
    return bitmap?.let { remember(it) { BitmapPainter(it) } }
}

private const val MAX_IMAGE_BYTES = 5 * 1024 * 1024
private const val MAX_IMAGE_SIDE = 1080

/**
 * Downloads and decodes an `https://` image: anything larger than 5 MB is refused and the bitmap is
 * downsampled to about 1080 px. `null` on any failure. Blocking: call it off the main thread.
 */
internal fun downloadImage(url: String): Bitmap? {
    if (!url.startsWith("https://", ignoreCase = true)) return null
    val connection = URL(url).openConnection() as? HttpURLConnection ?: return null
    return try {
        connection.connectTimeout = 10_000
        connection.readTimeout = 15_000
        connection.instanceFollowRedirects = true
        if (connection.responseCode !in 200..299) return null
        // Redirects never leave https (HttpURLConnection does not follow a protocol change).
        if (!connection.url.protocol.equals("https", ignoreCase = true)) return null
        if (connection.contentLengthLong > MAX_IMAGE_BYTES) return null
        val bytes = connection.inputStream.use { readCapped(it, MAX_IMAGE_BYTES) } ?: return null
        decodeDownsampled(bytes, MAX_IMAGE_SIDE)
    } catch (_: Exception) {
        null
    } finally {
        connection.disconnect()
    }
}

/** All of [input], or `null` once it passes [max] bytes. */
internal fun readCapped(input: InputStream, max: Int): ByteArray? {
    val out = ByteArrayOutputStream()
    val buffer = ByteArray(16 * 1024)
    while (true) {
        val n = input.read(buffer)
        if (n < 0) break
        if (out.size() + n > max) return null
        out.write(buffer, 0, n)
    }
    return out.toByteArray()
}

/** The power-of-two sample size that brings [width] × [height] to at most [maxSide] wide and 2 × [maxSide] high. */
internal fun sampleSize(width: Int, height: Int, maxSide: Int): Int {
    var sample = 1
    while (width / sample > maxSide || height / sample > maxSide * 2) sample *= 2
    return sample
}

private fun decodeDownsampled(bytes: ByteArray, maxSide: Int): Bitmap? {
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
    if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null
    val options = BitmapFactory.Options().apply { inSampleSize = sampleSize(bounds.outWidth, bounds.outHeight, maxSide) }
    return BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options)
}
