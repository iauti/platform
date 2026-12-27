package com.iautilabs.platform.ui

import com.iautilabs.platform.FeedbackPrompt
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotEquals
import kotlin.test.assertTrue

class FeedbackPromptStringsTest {
    @Test
    fun errorAndShakeAskDifferently() {
        val strings = FeedbackPromptStrings().resolve(resourceLookup("en"))
        val error = FeedbackPrompt(FeedbackPrompt.Trigger.ERROR, 0, errorName = "IOException")
        val shake = FeedbackPrompt(FeedbackPrompt.Trigger.SHAKE, 0)
        assertEquals("Something went wrong", strings.title(error))
        assertEquals("Report a problem?", strings.title(shake))
        assertNotEquals(strings.message(error), strings.message(shake))
        for (word in listOf(strings.report, strings.notNow)) assertTrue(word.isNotEmpty())
    }
}
