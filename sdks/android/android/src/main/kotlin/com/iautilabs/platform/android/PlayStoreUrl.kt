package com.iautilabs.platform.android

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.net.Uri
import com.iautilabs.platform.UpdateNotification

/** Links to an app's Google Play page, and a helper that opens the Play app when it is there. */
public object PlayStoreUrl {
    /** `https://play.google.com/store/apps/details?id=<package>`: use as `storeUrl` in the manifest. */
    public fun web(packageName: String): String = "https://play.google.com/store/apps/details?id=$packageName"

    /** `market://details?id=<package>`: opens the Play app directly. */
    public fun market(packageName: String): String = "market://details?id=$packageName"

    /**
     * Opens [url] (the update result's `storeUrl`) or this app's Play page. Tries the Play app first,
     * then the browser. Returns false when nothing could open it.
     */
    public fun open(context: Context, url: String? = null): Boolean {
        val pkg = context.packageName
        val candidates = buildList {
            if (url == null || url.startsWith("https://play.google.com/")) {
                val id = url?.let { Uri.parse(it).getQueryParameter("id") } ?: pkg
                add(Intent(Intent.ACTION_VIEW, Uri.parse(market(id))).setPackage(AndroidPlatform.PLAY_STORE_PACKAGE))
                add(Intent(Intent.ACTION_VIEW, Uri.parse(web(id))))
            } else {
                add(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
            }
        }
        for (intent in candidates) {
            try {
                context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                return true
            } catch (_: ActivityNotFoundException) {
                continue
            }
        }
        return false
    }

    /**
     * For a tapped update reminder (spec §13): opens the store link it carries, or this app's Play
     * page. [data] is the FCM message's data (or the launch intent's extras as strings). Returns
     * false for any other notification, so your own handling can take it.
     */
    public fun openUpdateReminder(context: Context, data: Map<String, String?>): Boolean {
        val update = UpdateNotification.fromData(data) ?: return false
        open(context, update.storeUrl?.takeIf { it.startsWith("https:") || it.startsWith("market:") })
        return true
    }
}
