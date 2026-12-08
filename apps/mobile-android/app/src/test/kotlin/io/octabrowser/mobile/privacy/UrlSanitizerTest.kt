package io.octabrowser.mobile.privacy

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class UrlSanitizerTest {

    @Test
    fun stripsKnownTrackingParametersPreservingFunctionalQuery() {
        val raw = "https://example.org/article?id=42&utm_source=newsletter&fbclid=abc123&gclid=xyz&page=2"
        val cleaned = UrlSanitizer.stripTrackingQueryParameters(raw)
        assertEquals("https://example.org/article?id=42&page=2", cleaned.url)
        assertEquals(3, cleaned.strippedCount)
    }

    @Test
    fun resolvesDomainVsSearchQueryWithoutLeakingToWrongProvider() {
        assertEquals(
            "https://eff.org",
            UrlSanitizer.resolveUserInput("eff.org", SearchProviderOption.DUCKDUCKGO)
        )
        assertEquals(
            "https://duckduckgo.com/?q=android+privacy",
            UrlSanitizer.resolveUserInput("android privacy", SearchProviderOption.DUCKDUCKGO)
        )
        assertEquals(
            "https://search.brave.com/search?q=geckoview",
            UrlSanitizer.resolveUserInput("geckoview", SearchProviderOption.BRAVE)
        )
    }

    @Test
    fun upgradesHttpAndBlocksUnsafeOrExternalIntents() {
        val upgraded = UrlSanitizer.evaluateNavigation(
            rawUrl = "http://example.org/news?utm_medium=email",
            stripTrackingParams = true,
            httpsOnly = true
        )
        assertTrue(upgraded is NavigationDecision.Allow)
        val allow = upgraded as NavigationDecision.Allow
        assertEquals("https://example.org/news", allow.sanitizedUrl)
        assertEquals(1, allow.strippedParamsCount)

        val unsafe = UrlSanitizer.evaluateNavigation(
            rawUrl = "javascript:alert(1)",
            stripTrackingParams = true,
            httpsOnly = true
        )
        assertTrue(unsafe is NavigationDecision.BlockUnsafe)

        val externalIntent = UrlSanitizer.evaluateNavigation(
            rawUrl = "intent://scan/#Intent;scheme=zxing;end",
            stripTrackingParams = true,
            httpsOnly = true
        )
        assertTrue(externalIntent is NavigationDecision.ConfirmExternalIntent)
    }
}
