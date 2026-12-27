package com.iautilabs.platform.android

import android.content.Context
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.os.SystemClock
import com.iautilabs.platform.ShakeSource
import kotlin.math.sqrt

/**
 * Shakes from the accelerometer, for the feedback prompt (manifest `feedback.shake`). The runtime
 * registers the sensor only while someone collects `feedback.prompt` and shake is on, so it costs
 * nothing otherwise. No permission needed.
 *
 * ```
 * IautiPlatform.builder("suitcase", AndroidPlatform.info(context)).use(AccelerometerShake(context))
 * ```
 *
 * @param thresholdG how hard: total acceleration above this many g (gravity included). Default 2.6 g,
 *   like the React Native SDK.
 * @param minIntervalMs one shake per this long.
 */
public class AccelerometerShake(
    context: Context,
    private val thresholdG: Float = ShakeDetector.DEFAULT_THRESHOLD_G,
    private val minIntervalMs: Long = ShakeDetector.DEFAULT_MIN_INTERVAL_MS,
) : ShakeSource {
    private val sensors = context.applicationContext.getSystemService(Context.SENSOR_SERVICE) as? SensorManager

    override fun onShake(listener: () -> Unit): AutoCloseable {
        val manager = sensors ?: return AutoCloseable {}
        val sensor = manager.getDefaultSensor(Sensor.TYPE_ACCELEROMETER) ?: return AutoCloseable {}
        val detector = ShakeDetector(thresholdG, minIntervalMs)
        val callback = object : SensorEventListener {
            override fun onSensorChanged(event: SensorEvent) {
                val (x, y, z) = Triple(event.values[0], event.values[1], event.values[2])
                if (detector.onSample(x, y, z, SystemClock.elapsedRealtime())) listener()
            }

            override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) {}
        }
        manager.registerListener(callback, sensor, SensorManager.SENSOR_DELAY_UI)
        return AutoCloseable { manager.unregisterListener(callback) }
    }
}

/** Decides from accelerometer samples (m/s²) whether the device was shaken. Pure, for tests. */
public class ShakeDetector(
    private val thresholdG: Float = DEFAULT_THRESHOLD_G,
    private val minIntervalMs: Long = DEFAULT_MIN_INTERVAL_MS,
) {
    private var last: Long? = null

    /** True when this sample is a shake: over the threshold and [minIntervalMs] after the last one. */
    public fun onSample(x: Float, y: Float, z: Float, nowMs: Long): Boolean {
        val g = sqrt(x * x + y * y + z * z) / GRAVITY
        if (g <= thresholdG) return false
        val previous = last
        if (previous != null && nowMs - previous <= minIntervalMs) return false
        last = nowMs
        return true
    }

    public companion object {
        public const val DEFAULT_THRESHOLD_G: Float = 2.6f
        public const val DEFAULT_MIN_INTERVAL_MS: Long = 1_500L
        private const val GRAVITY = 9.80665f
    }
}
