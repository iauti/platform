package com.iautilabs.platform.ui

import java.io.File
import javax.xml.parsers.DocumentBuilderFactory
import org.w3c.dom.Element

/** The languages the module ships. */
internal val shippedLanguages = listOf("en", "de", "ro", "ru")

/** name → text of the module's `strings.xml` for [language] (`values` for en, `values-xx` otherwise). */
internal fun resourceStrings(language: String): Map<String, String> {
    val dir = if (language == "en") "values" else "values-$language"
    val file = File("src/main/res/$dir/strings.xml")
    check(file.exists()) { "missing $file" }
    val doc = DocumentBuilderFactory.newInstance().newDocumentBuilder().parse(file)
    val nodes = doc.getElementsByTagName("string")
    return (0 until nodes.length).associate {
        val el = nodes.item(it) as Element
        el.getAttribute("name") to el.textContent.replace("\\'", "'").replace("\\\"", "\"")
    }
}

/** The module's R.string ids by name: what the code can reference. */
internal val resourceIds: Map<String, Int> = R.string::class.java.fields
    .filter { it.name.startsWith("iauti_platform_") }
    .associate { it.name to it.getInt(null) }

/** Resolves R.string ids from the XML, the way `Resources.getString` would in [language]. */
internal fun resourceLookup(language: String): Lookup {
    val byName = resourceStrings(language)
    val names = resourceIds.entries.associate { (name, id) -> id to name }
    return { id -> byName.getValue(names.getValue(id)) }
}
