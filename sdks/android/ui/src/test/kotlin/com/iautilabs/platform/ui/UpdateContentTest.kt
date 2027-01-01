package com.iautilabs.platform.ui

import com.iautilabs.platform.Outcome
import com.iautilabs.platform.Text
import com.iautilabs.platform.TextFormat
import java.io.ByteArrayInputStream
import kotlin.test.Test
import kotlin.test.assertContentEquals
import kotlin.test.assertEquals
import kotlin.test.assertNull

/** Spec §6.0: what the update prompt says, and the image loader's limits. */
class UpdateContentTest {
    private val en = UpdatePromptStrings().resolve(resourceLookup("en"))

    @Test
    fun noTitleAndNoBodyShowsTheSdksTitleAndBody() {
        val required = updateContent(Outcome.REQUIRED, null, null, en)!!
        assertEquals("Update required", required.title)
        assertEquals("This version is no longer supported. Please update to keep using the app.", required.body)
        assertEquals(TextFormat.PLAIN, required.format)
        assertNull(required.later)

        val blocked = updateContent(Outcome.BLOCK, Text(action = "Get it"), TextFormat.MARKDOWN, en)!!
        assertEquals(en.blockedTitle, blocked.title)
        assertEquals(en.blockedBody, blocked.body)
        assertEquals(TextFormat.PLAIN, blocked.format)
        assertEquals("Get it", blocked.action)

        val recommended = updateContent(Outcome.RECOMMENDED, Text(title = "", body = ""), null, en)!!
        assertEquals(en.recommendedTitle, recommended.title)
        assertEquals(en.recommendedBody, recommended.body)
        assertEquals(en.later, recommended.later)
        assertEquals(en.update, recommended.action)
    }

    @Test
    fun aManifestTitleWithoutBodyShowsNoBody() {
        val titled = updateContent(Outcome.REQUIRED, Text(title = "Please update"), TextFormat.PLAIN, en)!!
        assertEquals("Please update", titled.title)
        assertNull(titled.body)
    }

    @Test
    fun aManifestBodyKeepsItsFormat() {
        val bodyOnly = updateContent(Outcome.RECOMMENDED, Text(body = "**Faster** sync"), TextFormat.MARKDOWN, en)!!
        assertEquals(en.recommendedTitle, bodyOnly.title)
        assertEquals("**Faster** sync", bodyOnly.body)
        assertEquals(TextFormat.MARKDOWN, bodyOnly.format)
    }

    @Test
    fun noneShowsNothing() {
        assertNull(updateContent(Outcome.NONE, Text(title = "x"), null, en))
        assertNull(updateContent(Outcome.NOTICE, null, null, en))
    }

    @Test
    fun theSdkBodiesAreTranslated() {
        val ru = UpdatePromptStrings().resolve(resourceLookup("ru"))
        assertEquals("Эта версия больше не работает. Обновите приложение, чтобы продолжить.", ru.blockedBody)
        assertEquals("Own", UpdatePromptStrings(requiredBody = "Own").resolve(resourceLookup("de")).requiredBody)
    }

    @Test
    fun imagesAreCappedAndDownsampled() {
        val bytes = ByteArray(1000) { it.toByte() }
        assertContentEquals(bytes, readCapped(ByteArrayInputStream(bytes), 1000))
        assertNull(readCapped(ByteArrayInputStream(bytes), 999))
        assertEquals(1, sampleSize(1080, 600, 1080))
        assertEquals(2, sampleSize(2000, 1000, 1080))
        assertEquals(4, sampleSize(4000, 3000, 1080))
        assertEquals(4, sampleSize(500, 8000, 1080))
        assertNull(downloadImage("http://cdn.example.com/u.png"))
    }
}
