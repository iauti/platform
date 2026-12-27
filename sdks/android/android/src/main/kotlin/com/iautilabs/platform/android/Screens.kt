package com.iautilabs.platform.android

import android.app.Activity
import android.app.Application
import android.os.Build
import android.os.Bundle
import com.iautilabs.platform.Attachment
import com.iautilabs.platform.ScreenCapture
import com.iautilabs.platform.ScreenshotSource
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.util.concurrent.CopyOnWriteArrayList

/** Follows the activity the user sees (started), for screen captures and screenshot callbacks. */
private open class ActivityTracker(application: Application) : Application.ActivityLifecycleCallbacks {
    @Volatile var current: Activity? = null

    init {
        application.registerActivityLifecycleCallbacks(this)
    }

    override fun onActivityStarted(activity: Activity) {
        current = activity
    }

    override fun onActivityStopped(activity: Activity) {
        if (current === activity) current = null
    }

    override fun onActivityCreated(activity: Activity, savedInstanceState: Bundle?) {}
    override fun onActivityResumed(activity: Activity) {
        current = activity
    }
    override fun onActivityPaused(activity: Activity) {}
    override fun onActivitySaveInstanceState(activity: Activity, outState: Bundle) {}
    override fun onActivityDestroyed(activity: Activity) {
        if (current === activity) current = null
    }
}

/**
 * Captures the activity the user sees, for feedback triggers with `screenshot: attach` (spec §9.1).
 * Create it in `Application.onCreate` so it knows the current activity:
 *
 * ```
 * IautiPlatform.builder("suitcase", AndroidPlatform.info(app)).use(ActivityScreenCapture(app))
 * ```
 */
public class ActivityScreenCapture(application: Application, private val quality: Int = 70) : ScreenCapture {
    private val tracker = ActivityTracker(application)

    override suspend fun capture(): Attachment? = withContext(Dispatchers.Main) {
        tracker.current?.let { Screenshot.capture(it, quality) }
    }
}

/**
 * System screenshots for the `screenshot` feedback trigger, from `Activity.ScreenCaptureCallback`
 * (Android 14+; earlier versions never call back). The app declares
 * `<uses-permission android:name="android.permission.DETECT_SCREEN_CAPTURE" />` (a normal
 * permission, no prompt); without it this stays silent. The runtime listens only while someone
 * collects `feedback.prompt` and the trigger is on. Create it in `Application.onCreate`:
 *
 * ```
 * IautiPlatform.builder("suitcase", AndroidPlatform.info(app)).use(SystemScreenshots(app))
 * ```
 */
public class SystemScreenshots(application: Application) : ScreenshotSource {
    private val listeners = CopyOnWriteArrayList<() -> Unit>()
    private val registered = HashMap<Activity, Any>()

    private val tracker = object : ActivityTracker(application) {
        override fun onActivityStarted(activity: Activity) {
            super.onActivityStarted(activity)
            if (listeners.isNotEmpty()) register(activity)
        }

        override fun onActivityStopped(activity: Activity) {
            super.onActivityStopped(activity)
            unregister(activity)
        }
    }

    override fun onScreenshot(listener: () -> Unit): AutoCloseable {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.UPSIDE_DOWN_CAKE) return AutoCloseable {}
        listeners += listener
        tracker.current?.let { activity -> activity.runOnUiThread { register(activity) } }
        return AutoCloseable {
            listeners -= listener
            if (listeners.isEmpty()) tracker.current?.let { activity -> activity.runOnUiThread { unregister(activity) } }
        }
    }

    private fun register(activity: Activity) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.UPSIDE_DOWN_CAKE) return
        synchronized(registered) {
            if (registered.containsKey(activity) || listeners.isEmpty()) return
            val callback = Activity.ScreenCaptureCallback { listeners.forEach { it() } }
            try {
                activity.registerScreenCaptureCallback(activity.mainExecutor, callback)
                registered[activity] = callback
            } catch (_: SecurityException) {
                // DETECT_SCREEN_CAPTURE is not declared: the trigger stays silent.
            }
        }
    }

    private fun unregister(activity: Activity) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.UPSIDE_DOWN_CAKE) return
        synchronized(registered) {
            val callback = registered.remove(activity) as? Activity.ScreenCaptureCallback ?: return
            runCatching { activity.unregisterScreenCaptureCallback(callback) }
        }
    }
}
