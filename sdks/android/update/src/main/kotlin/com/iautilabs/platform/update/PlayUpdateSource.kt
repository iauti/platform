package com.iautilabs.platform.update

import android.content.Context
import com.google.android.play.core.appupdate.AppUpdateManagerFactory
import com.google.android.play.core.install.InstallException
import com.google.android.play.core.install.model.InstallErrorCode
import com.google.android.play.core.install.model.UpdateAvailability
import com.google.android.play.core.ktx.requestAppUpdateInfo
import com.iautilabs.platform.AppInfo
import com.iautilabs.platform.Plugin
import com.iautilabs.platform.StoreVersionSource

/**
 * Asks Google Play (In-App Updates) whether it has an update for this device and account, so nobody
 * is sent to a version still in review or not rolled out to them. It only asks: it never starts
 * Play's own update flow.
 *
 * Play gives no version name, so when it has nothing newer the store's version is the installed
 * one, and when it has an update the version is unknown and the manifest decides alone. Unknown
 * too when Play cannot tell: no Play Store, or a build Play did not install.
 */
public class PlayUpdateSource internal constructor(
    private val availability: suspend () -> Int,
) : StoreVersionSource {
    public constructor(context: Context) : this({ playAvailability(context.applicationContext) })

    override suspend fun latestVersion(info: AppInfo): String? =
        if (availability() == UpdateAvailability.UPDATE_NOT_AVAILABLE) info.version else null
}

/** [PlayUpdateSource] as a plugin: `.use(playUpdatePlugin(context))`. */
public fun playUpdatePlugin(context: Context): Plugin =
    Plugin(name = "play-update", storeVersionSource = PlayUpdateSource(context))

/** Errors that mean "Play has no say about this install", not that something broke. */
internal val NOT_FROM_PLAY: Set<Int> = setOf(
    InstallErrorCode.ERROR_API_NOT_AVAILABLE,
    InstallErrorCode.ERROR_PLAY_STORE_NOT_FOUND,
    InstallErrorCode.ERROR_APP_NOT_OWNED,
)

private suspend fun playAvailability(context: Context): Int = try {
    AppUpdateManagerFactory.create(context).requestAppUpdateInfo().updateAvailability()
} catch (e: InstallException) {
    if (e.errorCode in NOT_FROM_PLAY) UpdateAvailability.UNKNOWN else throw e
}
