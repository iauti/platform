package com.iautilabs.platform.ui

import androidx.compose.ui.text.LinkAnnotation
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import com.iautilabs.platform.TextBlock
import com.iautilabs.platform.parseText
import org.junit.jupiter.api.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class FormattedStringTest {
    @Test
    fun boldItalicAndLinksBecomeSpans() {
        val block = parseText("Hi **bold** ***both*** and [docs](https://x.y)").single() as TextBlock.Paragraph
        val s = formattedString(block.inlines)
        assertEquals("Hi bold both and docs", s.text)
        fun spanned(word: String) = s.spanStyles.filter { s.text.substring(it.start, it.end) == word }.map { it.item }
        assertTrue(spanned("bold").any { it.fontWeight == FontWeight.Bold })
        assertTrue(spanned("both").any { it.fontWeight == FontWeight.Bold })
        assertTrue(spanned("both").any { it.fontStyle == FontStyle.Italic })
        val link = s.getLinkAnnotations(0, s.length).single()
        assertEquals("docs", s.text.substring(link.start, link.end))
        assertEquals("https://x.y", (link.item as LinkAnnotation.Url).url)
    }
}
