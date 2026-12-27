package com.iautilabs.platform.ui

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/** Every SDK string exists in every shipped language, resolves from resources, and app text wins. */
class LocalizationTest {
    @Test
    fun everyLanguageHasEveryKey() {
        val en = resourceStrings("en")
        assertTrue(en.size > 20)
        assertEquals(resourceIds.keys, en.keys, "values/strings.xml and R.string differ")
        for (language in shippedLanguages) {
            val values = resourceStrings(language)
            assertEquals(en.keys, values.keys, "keys of $language")
            for ((name, text) in values) assertTrue(text.isNotBlank(), "$name is empty in $language")
            assertTrue(values.keys.all { it.startsWith("iauti_platform_") })
        }
    }

    private fun texts(value: Any): List<String> =
        value::class.java.declaredFields.filter { it.type == String::class.java }.map {
            it.isAccessible = true
            it.get(value) as String
        }

    @Test
    fun defaultsResolveInEveryLanguage() {
        for (language in shippedLanguages) {
            val lookup = resourceLookup(language)
            val all = texts(FeedbackFormStrings().resolve(lookup)) +
                texts(FeedbackPromptStrings().resolve(lookup)) +
                texts(UpdatePromptStrings().resolve(lookup)) +
                closeText("", lookup)
            assertTrue(all.size > 25)
            for (text in all) assertTrue(text.isNotBlank(), "empty text in $language")
        }
    }

    @Test
    fun germanIsGerman() {
        val de = resourceLookup("de")
        assertEquals("Feedback senden", FeedbackFormStrings().resolve(de).title)
        assertEquals("Später", UpdatePromptStrings().resolve(de).later)
        assertEquals("Schließen", closeText("", de))
        assertEquals("Send feedback", FeedbackFormStrings().resolve(resourceLookup("en")).title)
    }

    @Test
    fun appTextWins() {
        val de = resourceLookup("de")
        val form = FeedbackFormStrings(title = "Tell us", bug = "Fehler").resolve(de)
        assertEquals("Tell us", form.title)
        assertEquals("Fehler", form.label("bug"))
        assertEquals("Idee", form.label("idea"))
        assertEquals("Zu", closeText("Zu", de))
        assertEquals("Oops", FeedbackPromptStrings(errorTitle = "Oops").resolve(de).errorTitle)
    }
}
