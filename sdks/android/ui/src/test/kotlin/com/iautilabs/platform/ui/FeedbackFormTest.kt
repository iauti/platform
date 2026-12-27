package com.iautilabs.platform.ui

import com.iautilabs.platform.FeedbackError
import com.iautilabs.platform.ReportApp
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class FeedbackFormTest {
    @Test
    fun appLineShowsWhatTheReportCarries() {
        assertEquals("suitcase 1.2.0 (41), android 15, de-AT", appLine(ReportApp("suitcase", "android", "1.2.0", 41, "15", "de-AT")))
        assertEquals("a 1, android", appLine(ReportApp("a", "android", "1")))
    }

    @Test
    fun everyKindAndErrorHasWords() {
        val strings = FeedbackFormStrings().resolve(resourceLookup("en"))
        assertEquals(4, listOf("bug", "idea", "question", "praise").map(strings::label).toSet().size)
        assertEquals("custom", strings.label("custom"))
        for (e in FeedbackError.entries) assertTrue(strings.message(e).isNotEmpty())
    }
}
