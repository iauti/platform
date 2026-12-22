package com.iautilabs.platform.android

import android.content.Context
import android.content.pm.ApplicationInfo
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.os.Build
import com.iautilabs.platform.AppInfo
import java.util.Locale

/** Builds [AppInfo] from the running Android app. */
public object AndroidPlatform {
    public const val PLAY_STORE_PACKAGE: String = "com.android.vending"

    /** Version name/code, Android release, locale, region and install source of this app. */
    public fun info(context: Context): AppInfo {
        val pm = context.packageManager
        val pkg = packageInfo(pm, context.packageName)
        val locale = currentLocale(context)
        return AppInfo(
            platform = "android",
            version = pkg?.versionName ?: "0.0.0",
            build = pkg?.let { versionCode(it) },
            osVersion = Build.VERSION.RELEASE,
            locale = locale.toLanguageTag().takeIf { it != "und" },
            region = locale.country.takeIf { it.isNotEmpty() }?.uppercase(Locale.ROOT),
            installSource = installSource(context),
        )
    }

    /**
     * `dev` for debuggable builds, otherwise from the installer package: `play` for Google Play,
     * `sideload` for no installer or the system package installer, `unknown` for other stores.
     */
    public fun installSource(context: Context): String {
        if (context.applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE != 0) return "dev"
        return try {
            installSourceFromInstaller(installerPackage(context))
        } catch (_: Exception) {
            "unknown"
        }
    }

    /** The same mapping as the React Native SDK's `installSourceFromInstaller`. */
    public fun installSourceFromInstaller(installer: String?): String = when {
        installer.isNullOrEmpty() -> "sideload"
        installer == PLAY_STORE_PACKAGE -> "play"
        installer == "com.android.packageinstaller" || installer == "com.google.android.packageinstaller" -> "sideload"
        else -> "unknown"
    }

    private fun installerPackage(context: Context): String? {
        val pm = context.packageManager
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            pm.getInstallSourceInfo(context.packageName).installingPackageName
        } else {
            @Suppress("DEPRECATION")
            pm.getInstallerPackageName(context.packageName)
        }
    }

    private fun packageInfo(pm: PackageManager, name: String): PackageInfo? = try {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            pm.getPackageInfo(name, PackageManager.PackageInfoFlags.of(0))
        } else {
            @Suppress("DEPRECATION")
            pm.getPackageInfo(name, 0)
        }
    } catch (_: PackageManager.NameNotFoundException) {
        null
    }

    private fun versionCode(info: PackageInfo): Long =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            info.longVersionCode
        } else {
            @Suppress("DEPRECATION")
            info.versionCode.toLong()
        }

    private fun currentLocale(context: Context): Locale =
        context.resources.configuration.locales.takeIf { !it.isEmpty }?.get(0) ?: Locale.getDefault()
}
