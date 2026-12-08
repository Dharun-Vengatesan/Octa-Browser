package io.octabrowser.mobile.privacy

import io.octabrowser.mobile.browser.GeckoEngineManager
import io.octabrowser.mobile.browser.TabSessionManager
import org.mozilla.geckoview.StorageController

/**
 * One-tap Burn shredder wiping open tabs, engine caches, cookies, DOM storage,
 * and session telemetry cleanly.
 */
class BurnShredder(
    private val engine: GeckoEngineManager,
    private val tabs: TabSessionManager,
    private val inspector: PrivacyInspectorStore
) {
    fun burnEverything() {
        tabs.closeAllAndReset()
        engine.runtime.storageController.clearData(StorageController.ClearFlags.ALL)
        inspector.clearSessionTelemetry()
    }
}
