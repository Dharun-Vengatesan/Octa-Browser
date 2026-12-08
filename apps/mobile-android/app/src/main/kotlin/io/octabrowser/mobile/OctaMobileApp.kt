package io.octabrowser.mobile

import android.app.Application
import android.content.ComponentCallbacks2
import io.octabrowser.mobile.browser.GeckoEngineManager
import io.octabrowser.mobile.browser.TabSessionManager
import io.octabrowser.mobile.data.LocalPrivacyPreferences
import io.octabrowser.mobile.privacy.BurnShredder
import io.octabrowser.mobile.privacy.NetworkTunnelMonitor
import io.octabrowser.mobile.privacy.PrivacyInspectorStore

class OctaMobileApp : Application() {

    lateinit var preferences: LocalPrivacyPreferences
        private set
    lateinit var inspectorStore: PrivacyInspectorStore
        private set
    lateinit var tunnelMonitor: NetworkTunnelMonitor
        private set
    lateinit var geckoEngine: GeckoEngineManager
        private set
    lateinit var tabManager: TabSessionManager
        private set
    lateinit var burnShredder: BurnShredder
        private set

    override fun onCreate() {
        super.onCreate()
        preferences = LocalPrivacyPreferences(this)
        inspectorStore = PrivacyInspectorStore()
        tunnelMonitor = NetworkTunnelMonitor(this)

        val initial = preferences.settings.value
        geckoEngine = GeckoEngineManager(this, initial)
        inspectorStore.updateEnvironmentStatus(
            vpnActive = tunnelMonitor.isVpnTunnelActive(),
            dohLabel = initial.dohProvider.label
        )

        tabManager = TabSessionManager(
            engine = geckoEngine,
            inspectorStore = inspectorStore,
            settingsProvider = { preferences.settings.value },
            isVpnActiveProvider = { tunnelMonitor.isVpnTunnelActive() }
        )
        burnShredder = BurnShredder(geckoEngine, tabManager, inspectorStore)
    }

    override fun onTrimMemory(level: Int) {
        super.onTrimMemory(level)
        if (level >= ComponentCallbacks2.TRIM_MEMORY_RUNNING_LOW) {
            tabManager.suspendInactiveTabsForMemory()
        }
    }
}
