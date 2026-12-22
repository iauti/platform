package com.iautilabs.platform

/** A run of text in a formatted message (spec §10.1). [Plain] text may contain "\n" (a line break). */
public sealed interface TextInline {
    public data class Plain(val text: String) : TextInline
    public data class Bold(val children: List<TextInline>) : TextInline
    public data class Italic(val children: List<TextInline>) : TextInline

    /** Only `https:`, `http:` and `mailto:` addresses become links. */
    public data class Link(val url: String, val children: List<TextInline>) : TextInline
}

/** A block of a formatted message (spec §10.1). */
public sealed interface TextBlock {
    public data class Paragraph(val inlines: List<TextInline>) : TextBlock
    public data class Bullets(val items: List<List<TextInline>>) : TextBlock
    public data class Numbered(val items: List<List<TextInline>>, val start: Int) : TextBlock
}

private val BULLET = Regex("""^\s*[-*+]\s+(.*)$""")
private val ORDERED = Regex("""^\s*(\d{1,9})[.)]\s+(.*)$""")
private val AUTOLINK = Regex("""^<((?:https?://|mailto:)[^\s<>]+)>""", RegexOption.IGNORE_CASE)
private const val PUNCTUATION = "!\"#$%&'()*+,-./:;<=>?@[\\]^_`{|}~"

private fun isSafeUrl(url: String): Boolean {
    val lower = url.lowercase()
    return lower.startsWith("https://") || lower.startsWith("http://") || lower.startsWith("mailto:")
}

/**
 * Markdown limited to spec §10.1 → blocks an app renders with its own text views. Never throws:
 * anything it does not know stays as text. Same rules and conformance cases as every other SDK.
 */
public fun parseText(source: String): List<TextBlock> {
    val blocks = mutableListOf<TextBlock>()
    val para = mutableListOf<String>()
    var listNumbered = false
    var listStart = 1
    var items: MutableList<String>? = null

    fun flushPara() {
        if (para.isNotEmpty()) blocks += TextBlock.Paragraph(parseInline(para.joinToString("\n")))
        para.clear()
    }

    fun flushList() {
        val current = items ?: return
        val parsed = current.map { parseInline(it) }
        val last = blocks.lastOrNull()
        // A blank line between items does not split the list.
        when {
            !listNumbered && last is TextBlock.Bullets -> blocks[blocks.size - 1] = TextBlock.Bullets(last.items + parsed)
            listNumbered && last is TextBlock.Numbered -> blocks[blocks.size - 1] = TextBlock.Numbered(last.items + parsed, last.start)
            listNumbered -> blocks += TextBlock.Numbered(parsed, listStart)
            else -> blocks += TextBlock.Bullets(parsed)
        }
        items = null
    }

    for (raw in source.replace(Regex("\r\n?"), "\n").split("\n")) {
        val line = raw.trimEnd()
        if (line.isBlank()) {
            flushPara()
            flushList()
            continue
        }
        val bullet = BULLET.matchEntire(line)
        val ordered = if (bullet == null) ORDERED.matchEntire(line) else null
        if (bullet != null || ordered != null) {
            val numbered = ordered != null
            flushPara()
            if (items != null && listNumbered != numbered) flushList()
            if (items == null) {
                items = mutableListOf()
                listNumbered = numbered
                listStart = ordered?.groupValues?.get(1)?.toInt() ?: 1
            }
            items!! += (bullet?.groupValues?.get(1) ?: ordered!!.groupValues[2]).trim()
        } else if (items != null && line.first().isWhitespace()) {
            // An indented line continues the item above it.
            val list = items!!
            list[list.size - 1] = list.last() + "\n" + line.trim()
        } else {
            flushList()
            para += line.trim()
        }
    }
    flushPara()
    flushList()
    return blocks
}

/** The plain reading of a formatted message: for a system dialog or an accessibility label. */
public fun textToPlain(blocks: List<TextBlock>): String {
    fun inline(nodes: List<TextInline>): String = nodes.joinToString("") {
        when (it) {
            is TextInline.Plain -> it.text
            is TextInline.Bold -> inline(it.children)
            is TextInline.Italic -> inline(it.children)
            is TextInline.Link -> inline(it.children)
        }
    }
    return blocks.joinToString("\n\n") { block ->
        when (block) {
            is TextBlock.Paragraph -> inline(block.inlines)
            is TextBlock.Bullets -> block.items.joinToString("\n") { "• " + inline(it) }
            is TextBlock.Numbered -> block.items.withIndex().joinToString("\n") { (k, item) -> "${block.start + k}. " + inline(item) }
        }
    }
}

internal fun parseInline(s: String): List<TextInline> {
    val out = mutableListOf<TextInline>()
    val text = StringBuilder()
    fun push(node: TextInline) {
        if (text.isNotEmpty()) out += TextInline.Plain(text.toString())
        text.clear()
        out += node
    }
    var i = 0
    while (i < s.length) {
        val ch = s[i]
        if (ch == '\\' && i + 1 < s.length && s[i + 1] in PUNCTUATION) {
            text.append(s[i + 1])
            i += 2
            continue
        }
        if (ch == '<') {
            val m = AUTOLINK.find(s.substring(i))
            if (m != null) {
                val url = m.groupValues[1]
                push(TextInline.Link(url, listOf(TextInline.Plain(url))))
                i += m.value.length
                continue
            }
        }
        if (ch == '[') {
            val link = readLink(s, i)
            if (link != null) {
                val label = parseInline(link.label)
                if (isSafeUrl(link.url)) {
                    push(TextInline.Link(link.url, label))
                } else {
                    for (node in label) if (node is TextInline.Plain) text.append(node.text) else push(node)
                }
                i = link.end
                continue
            }
        }
        if (ch == '*' || ch == '_') {
            // "***both***": bold and italic at once.
            val triple = "$ch$ch$ch"
            if (s.startsWith(triple, i) && canOpen(s, i, triple)) {
                val close = findClose(s, i + 3, triple)
                if (close > 0) {
                    push(TextInline.Bold(listOf(TextInline.Italic(parseInline(s.substring(i + 3, close))))))
                    i = close + 3
                    continue
                }
            }
            val double = i + 1 < s.length && s[i + 1] == ch
            val delim = if (double) "$ch$ch" else "$ch"
            val close = if (canOpen(s, i, delim)) findClose(s, i + delim.length, delim) else -1
            if (close > 0) {
                val inner = parseInline(s.substring(i + delim.length, close))
                push(if (double) TextInline.Bold(inner) else TextInline.Italic(inner))
                i = close + delim.length
                continue
            }
            // Not emphasis: keep the whole run as text so "**" is not read as two "*".
            text.append(delim)
            i += delim.length
            continue
        }
        text.append(ch)
        i++
    }
    if (text.isNotEmpty()) out += TextInline.Plain(text.toString())
    return out
}

private fun String.at(i: Int): Char? = if (i in indices) this[i] else null
private fun isSpace(c: Char?) = c == null || c.isWhitespace()
private fun isWord(c: Char?) = c != null && c.isLetterOrDigit()

private fun canOpen(s: String, at: Int, delim: String): Boolean {
    val after = s.at(at + delim.length)
    if (isSpace(after) || after == delim[0]) return false
    // "_" inside a word (snake_case) is not emphasis.
    return !(delim[0] == '_' && isWord(s.at(at - 1)))
}

private fun canClose(s: String, at: Int, delim: String): Boolean {
    if (isSpace(s.at(at - 1))) return false
    if (s.at(at + delim.length) == delim[0] || s.at(at - 1) == delim[0]) return false
    return !(delim[0] == '_' && isWord(s.at(at + delim.length)))
}

/** The next unescaped [delim] that can close, skipping links. -1 when none. */
private fun findClose(s: String, from: Int, delim: String): Int {
    var j = from
    while (j < s.length) {
        val c = s[j]
        if (c == '\\') {
            j += 2
            continue
        }
        if (c == '[') {
            val link = readLink(s, j)
            if (link != null) {
                j = link.end
                continue
            }
        }
        if (s.startsWith(delim, j) && j > from && canClose(s, j, delim)) return j
        // Skip over a run of the other width so "**" never closes "*" and the reverse.
        if (c == delim[0]) while (s.at(j + 1) == c) j++
        j++
    }
    return -1
}

private class LinkMatch(val label: String, val url: String, val end: Int)

private fun readLink(s: String, start: Int): LinkMatch? {
    var j = start + 1
    while (j < s.length && s[j] != ']') {
        if (s[j] == '\\') j++ else if (s[j] == '[') return null
        j++
    }
    if (s.at(j) != ']' || s.at(j + 1) != '(') return null
    // Balanced parentheses may appear in the address: [x](https://w.org/A_(b)).
    var depth = 0
    var close = -1
    var k = j + 2
    while (k < s.length) {
        if (s[k] == '(') {
            depth++
        } else if (s[k] == ')') {
            if (depth == 0) {
                close = k
                break
            }
            depth--
        }
        k++
    }
    if (close < 0) return null
    val url = s.substring(j + 2, close).trim()
    if (url.isEmpty() || url.any { it.isWhitespace() }) return null
    return LinkMatch(s.substring(start + 1, j), url, close + 1)
}
