package com.iautilabs.platform.android

import android.content.Context
import android.content.SharedPreferences
import com.iautilabs.platform.KeyValueStorage

/** [KeyValueStorage] on a private SharedPreferences file (`iauti-platform` by default). Not backed up by itself. */
public class SharedPreferencesStorage(
    private val prefs: SharedPreferences,
) : KeyValueStorage {
    public constructor(context: Context, name: String = "iauti-platform") :
        this(context.applicationContext.getSharedPreferences(name, Context.MODE_PRIVATE))

    override suspend fun get(key: String): String? = prefs.getString(key, null)

    override suspend fun set(key: String, value: String) {
        prefs.edit().putString(key, value).apply()
    }

    override suspend fun remove(key: String) {
        prefs.edit().remove(key).apply()
    }
}
