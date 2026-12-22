package com.iautilabs.platform.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.LinkAnnotation
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextLinkStyles
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.withLink
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import com.iautilabs.platform.TextBlock
import com.iautilabs.platform.TextFormat
import com.iautilabs.platform.TextInline
import com.iautilabs.platform.parseText

/**
 * A message body the way the manifest asks for it (spec §10): [TextFormat.PLAIN] exactly as typed,
 * [TextFormat.MARKDOWN] with bold, italic, links and lists. Links open through `LocalUriHandler`.
 */
@Composable
public fun PlatformText(
    source: String,
    format: TextFormat,
    modifier: Modifier = Modifier,
    style: TextStyle = LocalTextStyle.current,
) {
    if (format == TextFormat.PLAIN) {
        Text(source, modifier, style = style)
        return
    }
    val linkColor = MaterialTheme.colorScheme.primary
    Column(modifier, verticalArrangement = Arrangement.spacedBy(8.dp)) {
        for (block in parseText(source)) {
            when (block) {
                is TextBlock.Paragraph -> Text(formattedString(block.inlines, linkColor), style = style)
                is TextBlock.Bullets -> ListBlock(block.items, linkColor, style) { "•" }
                is TextBlock.Numbered -> ListBlock(block.items, linkColor, style) { "${block.start + it}." }
            }
        }
    }
}

/**
 * Every marker sits in a cell as wide as the longest one ("10." in a list that reaches 10),
 * end-aligned with tabular digits, so the item texts start on one line ("1." and "2." alike).
 */
@Composable
private fun ListBlock(items: List<List<TextInline>>, linkColor: Color, style: TextStyle, marker: (Int) -> String) {
    val markerStyle = style.copy(fontFeatureSettings = "tnum")
    val widest = items.indices.map(marker).maxByOrNull { it.length }.orEmpty()
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        items.forEachIndexed { index, item ->
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Box(contentAlignment = Alignment.TopEnd) {
                    Text(widest, Modifier.alpha(0f).clearAndSetSemantics {}, style = markerStyle)
                    Text(marker(index), style = markerStyle)
                }
                Text(formattedString(item, linkColor), style = style)
            }
        }
    }
}

/** Inlines → an [AnnotatedString] that `Text` renders: bold, italic and tappable links. */
public fun formattedString(inlines: List<TextInline>, linkColor: Color = Color.Unspecified): AnnotatedString =
    buildAnnotatedString {
        val links = TextLinkStyles(SpanStyle(color = linkColor, textDecoration = TextDecoration.Underline))
        fun append(nodes: List<TextInline>) {
            for (node in nodes) when (node) {
                is TextInline.Plain -> append(node.text)
                is TextInline.Bold -> withStyle(SpanStyle(fontWeight = FontWeight.Bold)) { append(node.children) }
                is TextInline.Italic -> withStyle(SpanStyle(fontStyle = FontStyle.Italic)) { append(node.children) }
                is TextInline.Link -> withLink(LinkAnnotation.Url(node.url, links)) { append(node.children) }
            }
        }
        append(inlines)
    }
