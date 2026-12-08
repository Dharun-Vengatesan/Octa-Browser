package io.octabrowser.mobile.privacy

import org.junit.Assert.assertEquals
import org.junit.Test

class PrivacyInspectorStoreTest {

    @Test
    fun recordsRealCountersAndClearsCleanlyOnBurn() {
        val store = PrivacyInspectorStore()
        store.updateEnvironmentStatus(vpnActive = true, dohLabel = DohProviderOption.QUAD9.label)
        store.recordBlockedTracker("https://doubleclick.net/ad.js", TrackerCategory.ADVERTISING)
        store.recordStrippedParams(2)
        store.recordHttpsUpgrade()
        store.recordBlockedExternalIntent()

        val state = store.state.value
        assertEquals(1, state.blockedTrackersCount)
        assertEquals(2, state.strippedParamsCount)
        assertEquals(1, state.upgradedHttpsCount)
        assertEquals(1, state.blockedIntentCount)
        assertEquals(true, state.vpnActive)

        store.clearSessionTelemetry()
        val cleared = store.state.value
        assertEquals(0, cleared.blockedTrackersCount)
        assertEquals(0, cleared.strippedParamsCount)
        assertEquals(true, cleared.recentBlocked.isEmpty())
        assertEquals(true, cleared.vpnActive)
    }
}
