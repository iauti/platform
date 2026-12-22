package com.iautilabs.platform

import java.security.MessageDigest

/** FNV-1a 32-bit over the UTF-8 bytes of [input] (spec §5), as an unsigned value in a Long. */
public fun fnv1a32(input: String): Long {
    var hash = 0x811C9DC5L
    for (byte in input.toByteArray(Charsets.UTF_8)) {
        hash = hash xor (byte.toLong() and 0xFF)
        hash = (hash * 0x01000193L) and 0xFFFFFFFFL
    }
    return hash
}

/** The rollout bucket of an install for one rule, notice or moment: 0 … 9999. */
public fun rolloutBucket(key: String, installId: String): Int = (fnv1a32("$key:$installId") % 10000L).toInt()

/**
 * Whether an install is inside a [rollout] percentage (0–100, decimals allowed) keyed by [key].
 * No install id matches only a full rollout.
 */
public fun inRollout(key: String, installId: String?, rollout: Double): Boolean {
    val threshold = jsRound(rollout * 100)
    if (threshold >= 10000) return true
    if (installId.isNullOrEmpty() || threshold <= 0) return false
    return rolloutBucket(key, installId) < threshold
}

/** `Math.round` as JavaScript does it: halves round up (towards +∞). */
internal fun jsRound(value: Double): Long = kotlin.math.floor(value + 0.5).toLong()

/** SHA-256 of the UTF-8 bytes of [input] as lowercase hex. */
public fun sha256Hex(input: String): String {
    val digest = MessageDigest.getInstance("SHA-256").digest(input.toByteArray(Charsets.UTF_8))
    val out = StringBuilder(digest.size * 2)
    for (b in digest) {
        val v = b.toInt() and 0xFF
        out.append(HEX[v ushr 4]).append(HEX[v and 0x0F])
    }
    return out.toString()
}

private val HEX = "0123456789abcdef".toCharArray()
