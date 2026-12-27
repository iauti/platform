package com.iautilabs.platform.android

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class ShakeDetectorTest {
    private val g = 9.80665f

    @Test
    fun restingAndWalkingAreNotShakes() {
        val detector = ShakeDetector()
        assertFalse(detector.onSample(0f, 0f, g, 0))
        assertFalse(detector.onSample(0f, 1.5f * g, 1.5f * g, 100)) // ~2.1 g
    }

    @Test
    fun aHardJoltIsOneShakePerInterval() {
        val detector = ShakeDetector()
        val shakes = (0L..3000L step 100).count { t -> detector.onSample(3f * g, 0f, g, t) }
        // At 0 ms, then after more than 1.5 s (1600 ms); the next would be 3200 ms.
        assertEquals(2, shakes)
    }

    @Test
    fun theThresholdIsAnOption() {
        val gentle = ShakeDetector(thresholdG = 1.5f)
        assertTrue(gentle.onSample(0f, 1.5f * g, 1.5f * g, 0))
    }
}
