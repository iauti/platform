package com.iautilabs.platform.cloud

import com.iautilabs.platform.AppInfo
import com.iautilabs.platform.MemoryStorage
import kotlinx.coroutines.runBlocking
import org.junit.jupiter.api.Assumptions.assumeTrue
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertTrue

/** Reads the real manifest (GET only, writes nothing) when `PLATFORM_E2E_KEY` is set. */
class LiveTest {
    @Test
    fun manifestThenNotModified() = runBlocking {
        val key = System.getenv("PLATFORM_E2E_KEY")
        assumeTrue(key != null, "PLATFORM_E2E_KEY not set")
        val statuses = mutableListOf<Int>()
        val inner = UrlConnectionTransport()
        val transport = HttpTransport { request -> inner.send(request).also { statuses += it.status } }
        val cloud = PlatformCloud(key!!, presence = false, storage = MemoryStorage(), transport = transport)
        val info = AppInfo(platform = "android", version = "0.0.1")
        val first = assertNotNull(cloud.configSource.load(info))
        assertTrue(first.contains("\"schemaVersion\""))
        assertEquals(first, cloud.configSource.load(info))
        assertEquals(listOf(200, 304), statuses)
    }
}
