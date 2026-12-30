package com.iautilabs.platform.ui

import kotlin.test.Test
import kotlin.test.assertEquals

class StoreLinksTest {
    @Test
    fun theManifestLinkWins() {
        assertEquals(listOf("https://example.com/beta"), storeLinks("https://example.com/beta", "com.example.app"))
    }

    @Test
    fun withoutAStoreUrlUpdateOpensThisAppsPlayPage() {
        val expected = listOf(
            "market://details?id=com.example.app",
            "https://play.google.com/store/apps/details?id=com.example.app",
        )
        assertEquals(expected, storeLinks(null, "com.example.app"))
        assertEquals(expected, storeLinks("", "com.example.app"))
    }
}
