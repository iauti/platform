package com.iautilabs.platform

/**
 * Version comparison as defined in spec §4. Returns -1, 0 or 1.
 *
 * Split on the first `-` into core and pre-release; core is dot-separated integers (missing parts
 * are 0, non-numeric parts count as 0). A version with a pre-release is lower than the same core
 * without one; two pre-releases compare as plain strings. A leading `v` is ignored.
 */
public fun compareVersions(a: String, b: String): Int {
    val (coreA, preA) = splitVersion(a)
    val (coreB, preB) = splitVersion(b)
    val length = maxOf(coreA.size, coreB.size)
    for (i in 0 until length) {
        val x = coreA.getOrElse(i) { 0L }
        val y = coreB.getOrElse(i) { 0L }
        if (x != y) return if (x < y) -1 else 1
    }
    if (preA == preB) return 0
    if (preA == null) return 1
    if (preB == null) return -1
    return preA.compareTo(preB).coerceIn(-1, 1)
}

/** `a < b` by [compareVersions]. */
public fun versionLt(a: String, b: String): Boolean = compareVersions(a, b) < 0

private val DIGITS = Regex("^\\d+$")

private fun splitVersion(version: String): Pair<List<Long>, String?> {
    var trimmed = version.trim()
    if (trimmed.startsWith("v") || trimmed.startsWith("V")) trimmed = trimmed.substring(1)
    val dash = trimmed.indexOf('-')
    val core = if (dash == -1) trimmed else trimmed.substring(0, dash)
    val pre = if (dash == -1) null else trimmed.substring(dash + 1)
    val parts = core.split('.').map { if (DIGITS.matches(it)) it.toLongOrNull() ?: Long.MAX_VALUE else 0L }
    return parts to pre
}
