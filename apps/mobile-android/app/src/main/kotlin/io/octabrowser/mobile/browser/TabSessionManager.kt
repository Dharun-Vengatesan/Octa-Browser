package io.octabrowser.mobile.browser

import io.octabrowser.mobile.privacy.NavigationDecision
import io.octabrowser.mobile.privacy.PendingExternalIntent
import io.octabrowser.mobile.privacy.PrivacyInspectorStore
import io.octabrowser.mobile.privacy.PrivacySettings
import io.octabrowser.mobile.privacy.TrackerCategory
import io.octabrowser.mobile.privacy.UrlSanitizer
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import org.mozilla.geckoview.AllowOrDeny
import org.mozilla.geckoview.ContentBlocking
import org.mozilla.geckoview.GeckoResult
import org.mozilla.geckoview.GeckoSession
import org.mozilla.geckoview.GeckoSessionSettings
import java.util.UUID

data class BrowserTabSummary(
    val id: String,
    val title: String,
    val url: String,
    val isLoading: Boolean = false,
    val progress: Int = 0,
    val canGoBack: Boolean = false,
    val canGoForward: Boolean = false,
    val isPrivate: Boolean = true,
    val isSuspended: Boolean = false
)

data class TabsUiState(
    val tabs: List<BrowserTabSummary> = emptyList(),
    val activeTabId: String = "",
    val activeSession: GeckoSession? = null,
    val pendingExternalIntent: PendingExternalIntent? = null,
    val pendingBlockedBanner: String? = null
)

class TabSessionManager(
    private val engine: GeckoEngineManager,
    private val inspectorStore: PrivacyInspectorStore,
    private val settingsProvider: () -> PrivacySettings,
    private val isVpnActiveProvider: () -> Boolean
) {
    private data class ManagedTab(
        var summary: BrowserTabSummary,
        var session: GeckoSession?
    )

    private val managedTabs = mutableListOf<ManagedTab>()
    private val _uiState = MutableStateFlow(TabsUiState())
    val uiState: StateFlow<TabsUiState> = _uiState.asStateFlow()

    init {
        createTab("about:blank", activate = true)
    }

    fun createTab(initialInput: String = "about:blank", activate: Boolean = true): String {
        val tabId = UUID.randomUUID().toString()
        val settings = settingsProvider()
        val targetUrl = if (initialInput == "about:blank") {
            "about:blank"
        } else {
            UrlSanitizer.resolveUserInput(initialInput, settings.searchProvider)
        }

        val session = createConfiguredSession(tabId)
        val entry = ManagedTab(
            summary = BrowserTabSummary(
                id = tabId,
                title = if (targetUrl == "about:blank") "New Private Tab" else targetUrl,
                url = targetUrl,
                isPrivate = true,
                isSuspended = false
            ),
            session = session
        )
        managedTabs.add(entry)

        if (activate || _uiState.value.activeTabId.isBlank()) {
            switchToTab(tabId)
        } else {
            session.setActive(false)
            emitState()
        }

        if (targetUrl != "about:blank") {
            loadInTab(tabId, targetUrl)
        }
        return tabId
    }

    fun switchToTab(tabId: String) {
        val target = managedTabs.find { it.summary.id == tabId } ?: return

        for (tab in managedTabs) {
            if (tab.summary.id == tabId) {
                if (tab.session == null) {
                    val restored = createConfiguredSession(tab.summary.id)
                    tab.session = restored
                    tab.summary = tab.summary.copy(isSuspended = false)
                    if (tab.summary.url != "about:blank") {
                        restored.loadUri(tab.summary.url)
                    }
                }
                tab.session?.setActive(true)
            } else {
                tab.session?.setActive(false)
            }
        }

        _uiState.value = _uiState.value.copy(
            tabs = managedTabs.map { it.summary },
            activeTabId = target.summary.id,
            activeSession = target.session
        )
    }

    fun closeTab(tabId: String) {
        val idx = managedTabs.indexOfFirst { it.summary.id == tabId }
        if (idx == -1) return

        val removed = managedTabs.removeAt(idx)
        removed.session?.close()

        if (managedTabs.isEmpty()) {
            createTab("about:blank", activate = true)
            return
        }

        if (_uiState.value.activeTabId == tabId) {
            val fallback = managedTabs[idx.coerceAtMost(managedTabs.lastIndex)]
            switchToTab(fallback.summary.id)
        } else {
            emitState()
        }
    }

    fun closeAllAndReset(): Unit {
        for (tab in managedTabs) {
            tab.session?.close()
        }
        managedTabs.clear()
        createTab("about:blank", activate = true)
    }

    fun suspendInactiveTabsForMemory() {
        val activeId = _uiState.value.activeTabId
        var changed = false
        for (tab in managedTabs) {
            if (tab.summary.id != activeId && tab.session != null) {
                tab.session?.close()
                tab.session = null
                tab.summary = tab.summary.copy(isSuspended = true)
                changed = true
            }
        }
        if (changed) {
            emitState()
        }
    }

    fun loadInActiveTab(rawInput: String) {
        val activeId = _uiState.value.activeTabId
        if (activeId.isBlank()) {
            createTab(rawInput, activate = true)
            return
        }
        val settings = settingsProvider()
        val resolved = UrlSanitizer.resolveUserInput(rawInput, settings.searchProvider)
        loadInTab(activeId, resolved)
    }

    fun goBack(): Boolean {
        val active = managedTabs.find { it.summary.id == _uiState.value.activeTabId } ?: return false
        if (active.summary.canGoBack) {
            active.session?.goBack()
            return true
        }
        return false
    }

    fun goForward() {
        val active = managedTabs.find { it.summary.id == _uiState.value.activeTabId } ?: return
        if (active.summary.canGoForward) {
            active.session?.goForward()
        }
    }

    fun reloadOrStop() {
        val active = managedTabs.find { it.summary.id == _uiState.value.activeTabId } ?: return
        if (active.summary.isLoading) {
            active.session?.stop()
        } else {
            active.session?.reload()
        }
    }

    fun dismissExternalIntentPrompt() {
        _uiState.value = _uiState.value.copy(pendingExternalIntent = null)
    }

    fun dismissBanner() {
        _uiState.value = _uiState.value.copy(pendingBlockedBanner = null)
    }

    private fun loadInTab(tabId: String, url: String) {
        val settings = settingsProvider()
        if (settings.requireVpnTunnel && !isVpnActiveProvider() && url != "about:blank") {
            _uiState.value = _uiState.value.copy(
                pendingBlockedBanner = "VPN Kill Switch Active: Connect an Android VPN before loading external sites."
            )
            return
        }

        when (val decision = UrlSanitizer.evaluateNavigation(url, settings.stripTrackingParams, settings.httpsOnly)) {
            is NavigationDecision.Allow -> {
                if (decision.strippedParamsCount > 0) {
                    inspectorStore.recordStrippedParams(decision.strippedParamsCount)
                }
                if (url.startsWith("http://") && decision.sanitizedUrl.startsWith("https://")) {
                    inspectorStore.recordHttpsUpgrade()
                }
                val tab = managedTabs.find { it.summary.id == tabId } ?: return
                tab.session?.loadUri(decision.sanitizedUrl)
            }
            is NavigationDecision.ConfirmExternalIntent -> {
                inspectorStore.recordBlockedExternalIntent()
                _uiState.value = _uiState.value.copy(
                    pendingExternalIntent = PendingExternalIntent(decision.rawUrl, decision.scheme)
                )
            }
            is NavigationDecision.BlockUnsafe -> {
                _uiState.value = _uiState.value.copy(pendingBlockedBanner = decision.reason)
            }
        }
    }

    private fun createConfiguredSession(tabId: String): GeckoSession {
        val sessionSettings = GeckoSessionSettings.Builder()
            .usePrivateMode(true)
            .useTrackingProtection(true)
            .build()

        return GeckoSession(sessionSettings).apply {
            open(engine.runtime)

            contentBlockingDelegate = object : ContentBlocking.Delegate {
                override fun onContentBlocked(
                    session: GeckoSession,
                    event: ContentBlocking.BlockEvent
                ) {
                    val category = when {
                        (event.antiTrackingCategory and ContentBlocking.AntiTracking.AD) != 0 ->
                            TrackerCategory.ADVERTISING
                        (event.antiTrackingCategory and ContentBlocking.AntiTracking.SOCIAL) != 0 ->
                            TrackerCategory.SOCIAL
                        (event.antiTrackingCategory and ContentBlocking.AntiTracking.CRYPTOMINING) != 0 ->
                            TrackerCategory.CRYPTOMINER
                        (event.antiTrackingCategory and ContentBlocking.AntiTracking.FINGERPRINTING) != 0 ->
                            TrackerCategory.FINGERPRINTER
                        event.cookieBehaviorCategory != 0 ->
                            TrackerCategory.COOKIE_PARTITION
                        else -> UrlSanitizer.classifyHost(event.uri)
                    }
                    inspectorStore.recordBlockedTracker(event.uri, category)
                }
            }

            permissionDelegate = object : GeckoSession.PermissionDelegate {
                override fun onAndroidPermissionsRequest(
                    session: GeckoSession,
                    permissions: Array<out String>?,
                    callback: GeckoSession.PermissionDelegate.Callback
                ) {
                    // Zero-trust mobile default: reject hardware/OS permissions unless explicitly integrated.
                    callback.reject()
                }

                override fun onContentPermissionRequest(
                    session: GeckoSession,
                    perm: GeckoSession.PermissionDelegate.ContentPermission
                ): GeckoResult<Int> {
                    return GeckoResult.fromValue(
                        GeckoSession.PermissionDelegate.ContentPermission.VALUE_DENY
                    )
                }
            }

            navigationDelegate = object : GeckoSession.NavigationDelegate {
                override fun onLocationChange(
                    session: GeckoSession,
                    url: String?,
                    perms: MutableList<GeckoSession.PermissionDelegate.ContentPermission>,
                    hasUserGesture: Boolean
                ) {
                    if (url != null) {
                        updateTab(tabId) { it.copy(url = url) }
                    }
                }

                override fun onCanGoBack(session: GeckoSession, canGoBack: Boolean) {
                    updateTab(tabId) { it.copy(canGoBack = canGoBack) }
                }

                override fun onCanGoForward(session: GeckoSession, canGoForward: Boolean) {
                    updateTab(tabId) { it.copy(canGoForward = canGoForward) }
                }

                override fun onLoadRequest(
                    session: GeckoSession,
                    request: GeckoSession.NavigationDelegate.LoadRequest
                ): GeckoResult<AllowOrDeny> {
                    val settings = settingsProvider()
                    if (settings.requireVpnTunnel && !isVpnActiveProvider() && request.uri != "about:blank") {
                        _uiState.value = _uiState.value.copy(
                            pendingBlockedBanner = "VPN Kill Switch Active: External request blocked."
                        )
                        return GeckoResult.fromValue(AllowOrDeny.DENY)
                    }

                    val decision = UrlSanitizer.evaluateNavigation(
                        request.uri,
                        settings.stripTrackingParams,
                        settings.httpsOnly
                    )
                    return when (decision) {
                        is NavigationDecision.Allow -> {
                            if (decision.strippedParamsCount > 0) {
                                inspectorStore.recordStrippedParams(decision.strippedParamsCount)
                            }
                            if (decision.sanitizedUrl != request.uri) {
                                session.loadUri(decision.sanitizedUrl)
                                GeckoResult.fromValue(AllowOrDeny.DENY)
                            } else {
                                GeckoResult.fromValue(AllowOrDeny.ALLOW)
                            }
                        }
                        is NavigationDecision.ConfirmExternalIntent -> {
                            inspectorStore.recordBlockedExternalIntent()
                            _uiState.value = _uiState.value.copy(
                                pendingExternalIntent = PendingExternalIntent(decision.rawUrl, decision.scheme)
                            )
                            GeckoResult.fromValue(AllowOrDeny.DENY)
                        }
                        is NavigationDecision.BlockUnsafe -> {
                            _uiState.value = _uiState.value.copy(pendingBlockedBanner = decision.reason)
                            GeckoResult.fromValue(AllowOrDeny.DENY)
                        }
                    }
                }
            }

            progressDelegate = object : GeckoSession.ProgressDelegate {
                override fun onPageStart(session: GeckoSession, url: String) {
                    updateTab(tabId) { it.copy(isLoading = true, url = url, progress = 15) }
                }

                override fun onPageStop(session: GeckoSession, success: Boolean) {
                    updateTab(tabId) { it.copy(isLoading = false, progress = 100) }
                }

                override fun onProgressChange(session: GeckoSession, progress: Int) {
                    updateTab(tabId) { it.copy(progress = progress) }
                }
            }

            contentDelegate = object : GeckoSession.ContentDelegate {
                override fun onTitleChange(session: GeckoSession, title: String?) {
                    if (!title.isNullOrBlank()) {
                        updateTab(tabId) { it.copy(title = title) }
                    }
                }
            }
        }
    }

    private fun updateTab(tabId: String, updater: (BrowserTabSummary) -> BrowserTabSummary) {
        val entry = managedTabs.find { it.summary.id == tabId } ?: return
        entry.summary = updater(entry.summary)
        emitState()
    }

    private fun emitState() {
        val current = _uiState.value
        val activeEntry = managedTabs.find { it.summary.id == current.activeTabId }
        _uiState.value = current.copy(
            tabs = managedTabs.map { it.summary },
            activeSession = activeEntry?.session
        )
    }
}
