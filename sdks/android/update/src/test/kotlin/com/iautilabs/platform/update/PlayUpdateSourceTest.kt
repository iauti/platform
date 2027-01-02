package com.iautilabs.platform.update

import com.google.android.play.core.install.model.UpdateAvailability
import com.iautilabs.platform.AppInfo
import com.iautilabs.platform.BundledConfig
import com.iautilabs.platform.IautiPlatform
import com.iautilabs.platform.Outcome
import com.iautilabs.platform.UpdateReason
import com.iautilabs.platform.UpdateResult
import kotlinx.coroutines.runBlocking
import org.junit.jupiter.api.Test
import kotlin.test.assertEquals

class PlayUpdateSourceTest {
    private fun decide(platform: String, availability: suspend () -> Int): UpdateResult = runBlocking {
        val ops = IautiPlatform.builder(app = "test", info = AppInfo(version = "1.4.0"))
            .use(BundledConfig("""{ "schemaVersion": 1, "platforms": { "android": $platform } }"""))
            .use(PlayUpdateSource(availability))
            .build()
        ops.start()
        ops.updates.state.value
    }

    @Test
    fun holdsThePromptBackWhilePlayHasNoUpdate() {
        val play: suspend () -> Int = { UpdateAvailability.UPDATE_NOT_AVAILABLE }
        assertEquals(UpdateReason.STORE_NOT_READY, decide("""{ "latest": "1.5.0" }""", play).reason)
        assertEquals(UpdateReason.STORE_NOT_READY, decide("""{ "minimum": "1.5.0" }""", play).reason)
    }

    @Test
    fun theManifestDecidesWhenPlayHasAnUpdateOrCannotTell() {
        val answers = listOf(
            UpdateAvailability.UPDATE_AVAILABLE,
            UpdateAvailability.DEVELOPER_TRIGGERED_UPDATE_IN_PROGRESS,
            UpdateAvailability.UNKNOWN,
        )
        for (answer in answers) assertEquals(Outcome.RECOMMENDED, decide("""{ "latest": "1.5.0" }""") { answer }.outcome)
        assertEquals(Outcome.RECOMMENDED, decide("""{ "latest": "1.5.0" }""") { error("Play failed") }.outcome)
    }
}
