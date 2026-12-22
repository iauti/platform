package com.iautilabs.platform.android

import android.app.Activity
import android.graphics.Bitmap
import android.graphics.Canvas
import android.util.Base64
import android.view.View
import com.iautilabs.platform.Attachment
import java.io.ByteArrayOutputStream

/** Captures what the user sees as a JPEG attachment for a feedback report. */
public object Screenshot {
    /** The activity's window. Call it before you show the feedback form over it. */
    public fun capture(activity: Activity, quality: Int = 70): Attachment? = capture(activity.window.decorView.rootView, quality)

    /** Any laid-out view, as `screenshot.jpg`; null when it has no size yet. */
    public fun capture(view: View, quality: Int = 70): Attachment? {
        if (view.width <= 0 || view.height <= 0) return null
        return try {
            val bitmap = Bitmap.createBitmap(view.width, view.height, Bitmap.Config.ARGB_8888)
            view.draw(Canvas(bitmap))
            val out = ByteArrayOutputStream()
            bitmap.compress(Bitmap.CompressFormat.JPEG, quality.coerceIn(1, 100), out)
            bitmap.recycle()
            val bytes = out.toByteArray()
            Attachment("screenshot.jpg", "image/jpeg", data = Base64.encodeToString(bytes, Base64.NO_WRAP), bytes = bytes.size.toLong())
        } catch (_: Throwable) {
            null
        }
    }
}
