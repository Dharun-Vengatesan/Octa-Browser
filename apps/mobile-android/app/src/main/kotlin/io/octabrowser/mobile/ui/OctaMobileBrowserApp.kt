package io.octabrowser.mobile.ui

import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.DeleteForever
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.Shield
import androidx.compose.material.icons.filled.Tab
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import io.octabrowser.mobile.OctaMobileApp
import io.octabrowser.mobile.browser.BrowserTabSummary
import io.octabrowser.mobile.privacy.DohProviderOption
import io.octabrowser.mobile.privacy.PrivacySettings
import io.octabrowser.mobile.privacy.PrivacyTelemetryState
import io.octabrowser.mobile.privacy.SearchProviderOption
import io.octabrowser.mobile.privacy.UrlSanitizer
import io.octabrowser.mobile.ui.theme.OctaAccent
import io.octabrowser.mobile.ui.theme.OctaBg
import io.octabrowser.mobile.ui.theme.OctaBorder
import io.octabrowser.mobile.ui.theme.OctaDanger
import io.octabrowser.mobile.ui.theme.OctaElevated
import io.octabrowser.mobile.ui.theme.OctaMuted
import io.octabrowser.mobile.ui.theme.OctaSurface
import io.octabrowser.mobile.ui.theme.OctaTeal
import io.octabrowser.mobile.ui.theme.OctaText
import io.octabrowser.mobile.ui.theme.OctaWarning
import org.mozilla.geckoview.GeckoView

private enum class ActiveSheet {
    NONE,
    PRIVACY,
    TABS,
    SETTINGS
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun OctaMobileBrowserApp(
    app: OctaMobileApp,
    onFlagSecureChanged: (Boolean) -> Unit
) {
    val tabsState by app.tabManager.uiState.collectAsState()
    val settings by app.preferences.settings.collectAsState()
    val telemetry by app.inspectorStore.state.collectAsState()

    val activeTab = tabsState.tabs.find { it.id == tabsState.activeTabId }
    var addressDraft by remember { mutableStateOf("") }
    var activeSheet by remember { mutableStateOf(ActiveSheet.NONE) }

    val focusManager = LocalFocusManager.current
    val context = LocalContext.current

    LaunchedEffect(activeTab?.url) {
        val currentUrl = activeTab?.url ?: "about:blank"
        addressDraft = if (currentUrl == "about:blank") "" else currentUrl
    }

    LaunchedEffect(settings.flagSecure) {
        onFlagSecureChanged(settings.flagSecure)
    }

    Scaffold(
        containerColor = OctaBg,
        modifier = Modifier
            .fillMaxSize()
            .statusBarsPadding()
            .navigationBarsPadding()
            .imePadding()
    ) { innerPadding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
                .background(OctaBg)
        ) {
            if (tabsState.pendingBlockedBanner != null) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(OctaWarning.copy(alpha = 0.16f))
                        .padding(horizontal = 12.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Text(
                        text = tabsState.pendingBlockedBanner ?: "",
                        color = OctaWarning,
                        fontSize = 12.sp,
                        modifier = Modifier.weight(1f)
                    )
                    IconButton(
                        onClick = { app.tabManager.dismissBanner() },
                        modifier = Modifier.size(24.dp)
                    ) {
                        Icon(Icons.Default.Close, contentDescription = "Dismiss", tint = OctaWarning)
                    }
                }
            }

            // Main Web Surface or Clean Private Home
            Box(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth()
                    .background(OctaBg)
            ) {
                if (activeTab == null || activeTab.url == "about:blank") {
                    OctaPrivateHomeSurface(
                        settings = settings,
                        telemetry = telemetry,
                        onQuickNavigate = { url -> app.tabManager.loadInActiveTab(url) }
                    )
                } else {
                    val activeSession = tabsState.activeSession
                    AndroidView(
                        factory = { ctx -> GeckoView(ctx) },
                        update = { view ->
                            if (activeSession != null && view.session !== activeSession) {
                                view.setSession(activeSession)
                            }
                        },
                        modifier = Modifier.fillMaxSize()
                    )
                }

                if (activeTab?.isLoading == true) {
                    LinearProgressIndicator(
                        progress = { (activeTab.progress.coerceIn(5, 100)) / 100f },
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(2.dp)
                            .align(Alignment.BottomCenter),
                        color = OctaAccent,
                        trackColor = OctaSurface
                    )
                }
            }

            HorizontalDivider(color = OctaBorder, thickness = 1.dp)

            // One-Handed Ergonomic Bottom Privacy OmniBar & Actions
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(OctaSurface)
                    .padding(horizontal = 10.dp, vertical = 8.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(12.dp))
                        .background(OctaBg)
                        .border(1.dp, OctaBorder, RoundedCornerShape(12.dp))
                        .padding(horizontal = 10.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Icon(
                        imageVector = Icons.Default.Lock,
                        contentDescription = "HTTPS / Private Mode",
                        tint = if ((activeTab?.url ?: "").startsWith("https://")) OctaTeal else OctaAccent,
                        modifier = Modifier.size(16.dp)
                    )
                    if (UrlSanitizer.isPunycodeHost(activeTab?.url ?: "")) {
                        Spacer(modifier = Modifier.width(6.dp))
                        Text(
                            text = "IDN",
                            color = OctaWarning,
                            fontSize = 10.sp,
                            fontFamily = FontFamily.Monospace
                        )
                    }
                    Spacer(modifier = Modifier.width(8.dp))
                    Box(modifier = Modifier.weight(1f)) {
                        if (addressDraft.isEmpty()) {
                            Text(
                                text = "Search ${settings.searchProvider.label} or enter URL...",
                                color = OctaMuted,
                                fontSize = 13.sp,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                        }
                        BasicTextField(
                            value = addressDraft,
                            onValueChange = { addressDraft = it },
                            singleLine = true,
                            textStyle = TextStyle(
                                color = OctaText,
                                fontSize = 13.sp,
                                fontFamily = FontFamily.Monospace
                            ),
                            cursorBrush = SolidColor(OctaAccent),
                            keyboardOptions = KeyboardOptions(
                                keyboardType = KeyboardType.Uri,
                                imeAction = ImeAction.Go
                            ),
                            keyboardActions = KeyboardActions(
                                onGo = {
                                    focusManager.clearFocus()
                                    app.tabManager.loadInActiveTab(addressDraft)
                                }
                            ),
                            modifier = Modifier.fillMaxWidth()
                        )
                    }
                    if (addressDraft.isNotEmpty()) {
                        IconButton(
                            onClick = { addressDraft = "" },
                            modifier = Modifier.size(22.dp)
                        ) {
                            Icon(Icons.Default.Close, contentDescription = "Clear", tint = OctaMuted)
                        }
                    }
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    IconButton(
                        onClick = { app.tabManager.goBack() },
                        enabled = activeTab?.canGoBack == true,
                        modifier = Modifier.size(36.dp)
                    ) {
                        Icon(
                            Icons.AutoMirrored.Filled.ArrowBack,
                            contentDescription = "Back",
                            tint = if (activeTab?.canGoBack == true) OctaText else OctaMuted
                        )
                    }

                    IconButton(
                        onClick = { app.tabManager.reloadOrStop() },
                        modifier = Modifier.size(36.dp)
                    ) {
                        Icon(
                            if (activeTab?.isLoading == true) Icons.Default.Close else Icons.Default.Refresh,
                            contentDescription = "Reload",
                            tint = OctaText
                        )
                    }

                    // Live Privacy Inspector Trigger
                    Row(
                        modifier = Modifier
                            .clip(RoundedCornerShape(8.dp))
                            .background(OctaElevated)
                            .border(1.dp, OctaBorder, RoundedCornerShape(8.dp))
                            .clickable {
                                app.inspectorStore.updateEnvironmentStatus(
                                    vpnActive = app.tunnelMonitor.isVpnTunnelActive(),
                                    dohLabel = settings.dohProvider.label
                                )
                                activeSheet = ActiveSheet.PRIVACY
                            }
                            .padding(horizontal = 10.dp, vertical = 6.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Icon(
                            Icons.Default.Shield,
                            contentDescription = "Privacy Inspector",
                            tint = OctaTeal,
                            modifier = Modifier.size(15.dp)
                        )
                        Spacer(modifier = Modifier.width(5.dp))
                        Text(
                            text = "${telemetry.blockedTrackersCount + telemetry.strippedParamsCount}",
                            color = OctaText,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                            fontFamily = FontFamily.Monospace
                        )
                    }

                    // One-Tap Burn Button
                    Row(
                        modifier = Modifier
                            .clip(RoundedCornerShape(8.dp))
                            .background(OctaDanger.copy(alpha = 0.16f))
                            .border(1.dp, OctaDanger.copy(alpha = 0.45f), RoundedCornerShape(8.dp))
                            .clickable { app.burnShredder.burnEverything() }
                            .padding(horizontal = 10.dp, vertical = 6.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Icon(
                            Icons.Default.DeleteForever,
                            contentDescription = "Burn Tabs & Data",
                            tint = OctaDanger,
                            modifier = Modifier.size(16.dp)
                        )
                        Spacer(modifier = Modifier.width(4.dp))
                        Text(
                            text = "Burn",
                            color = OctaDanger,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Bold
                        )
                    }

                    // Tabs Count Trigger
                    Row(
                        modifier = Modifier
                            .clip(RoundedCornerShape(8.dp))
                            .background(OctaElevated)
                            .clickable { activeSheet = ActiveSheet.TABS }
                            .padding(horizontal = 9.dp, vertical = 6.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Icon(
                            Icons.Default.Tab,
                            contentDescription = "Tabs",
                            tint = OctaAccent,
                            modifier = Modifier.size(15.dp)
                        )
                        Spacer(modifier = Modifier.width(4.dp))
                        Text(
                            text = "${tabsState.tabs.size}",
                            color = OctaText,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold
                        )
                    }

                    IconButton(
                        onClick = { activeSheet = ActiveSheet.SETTINGS },
                        modifier = Modifier.size(36.dp)
                    ) {
                        Icon(Icons.Default.Settings, contentDescription = "Settings", tint = OctaText)
                    }
                }
            }
        }
    }

    // External Intent Confirmation Guard
    val pendingIntent = tabsState.pendingExternalIntent
    if (pendingIntent != null) {
        AlertDialog(
            onDismissRequest = { app.tabManager.dismissExternalIntentPrompt() },
            containerColor = OctaSurface,
            title = { Text("Block External App Launch?", color = OctaText, fontSize = 16.sp) },
            text = {
                Text(
                    "A webpage requested opening an external app (${pendingIntent.scheme}:). Leaving the isolated browser can reveal activity to third-party apps.",
                    color = OctaMuted,
                    fontSize = 13.sp
                )
            },
            confirmButton = {
                TextButton(
                    onClick = {
                        app.tabManager.dismissExternalIntentPrompt()
                        runCatching {
                            context.startActivity(
                                Intent(Intent.ACTION_VIEW, Uri.parse(pendingIntent.url))
                                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                            )
                        }
                    }
                ) {
                    Text("Open External App", color = OctaWarning)
                }
            },
            dismissButton = {
                TextButton(onClick = { app.tabManager.dismissExternalIntentPrompt() }) {
                    Text("Keep Blocked", color = OctaTeal)
                }
            }
        )
    }

    // Bottom Sheets: Privacy Inspector, Tabs, Settings
    if (activeSheet != ActiveSheet.NONE) {
        ModalBottomSheet(
            onDismissRequest = { activeSheet = ActiveSheet.NONE },
            containerColor = OctaSurface
        ) {
            when (activeSheet) {
                ActiveSheet.PRIVACY -> PrivacyInspectorSheet(telemetry = telemetry)
                ActiveSheet.TABS -> TabsSheet(
                    tabs = tabsState.tabs,
                    activeTabId = tabsState.activeTabId,
                    onSelectTab = { id ->
                        app.tabManager.switchToTab(id)
                        activeSheet = ActiveSheet.NONE
                    },
                    onCloseTab = { id -> app.tabManager.closeTab(id) },
                    onNewTab = {
                        app.tabManager.createTab("about:blank", activate = true)
                        activeSheet = ActiveSheet.NONE
                    }
                )
                ActiveSheet.SETTINGS -> SettingsSheet(
                    settings = settings,
                    onUpdate = { updater ->
                        app.preferences.update(updater)
                        val updated = app.preferences.settings.value
                        app.geckoEngine.applyPrivacySettings(updated)
                        app.inspectorStore.updateEnvironmentStatus(
                            vpnActive = app.tunnelMonitor.isVpnTunnelActive(),
                            dohLabel = updated.dohProvider.label
                        )
                    }
                )
                ActiveSheet.NONE -> {}
            }
        }
    }
}

@Composable
private fun OctaPrivateHomeSurface(
    settings: PrivacySettings,
    telemetry: PrivacyTelemetryState,
    onQuickNavigate: (String) -> Unit
) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(24.dp),
        verticalArrangement = Arrangement.Center,
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Icon(
            imageVector = Icons.Default.Shield,
            contentDescription = null,
            tint = OctaTeal,
            modifier = Modifier.size(44.dp)
        )
        Spacer(modifier = Modifier.height(12.dp))
        Text(
            text = "OCTA Privacy",
            color = OctaText,
            fontSize = 24.sp,
            fontWeight = FontWeight.Bold
        )
        Text(
            text = "Explore the internet. Stay in control.",
            color = OctaMuted,
            fontSize = 13.sp
        )
        Spacer(modifier = Modifier.height(20.dp))

        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(14.dp))
                .background(OctaSurface)
                .border(1.dp, OctaBorder, RoundedCornerShape(14.dp))
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            StatusLine("Engine", "GeckoView Strict ETP + Total Cookie")
            StatusLine("DNS-over-HTTPS", settings.dohProvider.label)
            StatusLine("HTTPS-Only", if (settings.httpsOnly) "Enforced" else "Off")
            StatusLine("Session Mode", "Ephemeral Private (Zero History)")
            StatusLine("VPN Tunnel", if (telemetry.vpnActive) "Active (Android VPN)" else "Not Connected")
            StatusLine("Screen Privacy", if (settings.flagSecure) "FLAG_SECURE Active" else "Standard")
        }

        Spacer(modifier = Modifier.height(16.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            QuickChip("DuckDuckGo") { onQuickNavigate("https://duckduckgo.com") }
            QuickChip("Wikipedia") { onQuickNavigate("https://en.wikipedia.org") }
        }
    }
}

@Composable
private fun QuickChip(label: String, onClick: () -> Unit) {
    Box(
        modifier = Modifier
            .clip(RoundedCornerShape(10.dp))
            .background(OctaElevated)
            .border(1.dp, OctaBorder, RoundedCornerShape(10.dp))
            .clickable(onClick = onClick)
            .padding(horizontal = 14.dp, vertical = 8.dp)
    ) {
        Text(text = label, color = OctaAccent, fontSize = 12.sp, fontWeight = FontWeight.Medium)
    }
}

@Composable
private fun StatusLine(label: String, value: String) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween
    ) {
        Text(text = label, color = OctaMuted, fontSize = 12.sp)
        Text(text = value, color = OctaText, fontSize = 12.sp, fontFamily = FontFamily.Monospace)
    }
}

@Composable
private fun PrivacyInspectorSheet(telemetry: PrivacyTelemetryState) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 18.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Text("Live Privacy Inspector", color = OctaText, fontSize = 18.sp, fontWeight = FontWeight.Bold)
        Text(
            "Counters reflect real runtime events intercepted by GeckoView and UrlSanitizer.",
            color = OctaMuted,
            fontSize = 12.sp
        )

        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            StatCard("Trackers Blocked", telemetry.blockedTrackersCount.toString(), Modifier.weight(1f))
            StatCard("Params Stripped", telemetry.strippedParamsCount.toString(), Modifier.weight(1f))
            StatCard("HTTPS Upgrades", telemetry.upgradedHttpsCount.toString(), Modifier.weight(1f))
        }

        StatusLine("DoH Resolver", telemetry.dohLabel)
        StatusLine("VPN Status", if (telemetry.vpnActive) "Detected" else "Direct Network")
        StatusLine("Blocked Intents", "${telemetry.blockedIntentCount}")

        HorizontalDivider(color = OctaBorder)
        Text("Recent Blocked Requests", color = OctaMuted, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)

        if (telemetry.recentBlocked.isEmpty()) {
            Text("No blocked tracker requests recorded in this burn session.", color = OctaMuted, fontSize = 12.sp)
        } else {
            LazyColumn(modifier = Modifier.height(180.dp)) {
                items(telemetry.recentBlocked, key = { it.id }) { item ->
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(vertical = 4.dp),
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Text(
                            text = item.host,
                            color = OctaText,
                            fontSize = 12.sp,
                            fontFamily = FontFamily.Monospace,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.weight(1f)
                        )
                        Spacer(modifier = Modifier.width(8.dp))
                        Text(item.category.label, color = OctaTeal, fontSize = 11.sp)
                    }
                }
            }
        }
        Spacer(modifier = Modifier.height(12.dp))
    }
}

@Composable
private fun StatCard(label: String, value: String, modifier: Modifier = Modifier) {
    Column(
        modifier = modifier
            .clip(RoundedCornerShape(10.dp))
            .background(OctaBg)
            .border(1.dp, OctaBorder, RoundedCornerShape(10.dp))
            .padding(10.dp)
    ) {
        Text(value, color = OctaAccent, fontSize = 18.sp, fontWeight = FontWeight.Bold, fontFamily = FontFamily.Monospace)
        Text(label, color = OctaMuted, fontSize = 11.sp)
    }
}

@Composable
private fun TabsSheet(
    tabs: List<BrowserTabSummary>,
    activeTabId: String,
    onSelectTab: (String) -> Unit,
    onCloseTab: (String) -> Unit,
    onNewTab: () -> Unit
) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 18.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text("Private Tabs (${tabs.size})", color = OctaText, fontSize = 18.sp, fontWeight = FontWeight.Bold)
            Row(
                modifier = Modifier
                    .clip(RoundedCornerShape(8.dp))
                    .background(OctaAccent)
                    .clickable(onClick = onNewTab)
                    .padding(horizontal = 12.dp, vertical = 6.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Icon(Icons.Default.Add, contentDescription = null, tint = OctaBg, modifier = Modifier.size(16.dp))
                Spacer(modifier = Modifier.width(4.dp))
                Text("New Tab", color = OctaBg, fontSize = 12.sp, fontWeight = FontWeight.Bold)
            }
        }

        LazyColumn(modifier = Modifier.height(240.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            items(tabs, key = { it.id }) { tab ->
                val isSelected = tab.id == activeTabId
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(10.dp))
                        .background(if (isSelected) OctaElevated else OctaBg)
                        .border(1.dp, if (isSelected) OctaAccent else OctaBorder, RoundedCornerShape(10.dp))
                        .clickable { onSelectTab(tab.id) }
                        .padding(horizontal = 12.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = if (tab.isSuspended) "[Suspended] ${tab.title}" else tab.title,
                            color = OctaText,
                            fontSize = 13.sp,
                            fontWeight = FontWeight.Medium,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                        Text(
                            text = tab.url,
                            color = OctaMuted,
                            fontSize = 11.sp,
                            fontFamily = FontFamily.Monospace,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                    IconButton(onClick = { onCloseTab(tab.id) }, modifier = Modifier.size(28.dp)) {
                        Icon(Icons.Default.Close, contentDescription = "Close tab", tint = OctaMuted)
                    }
                }
            }
        }
        Spacer(modifier = Modifier.height(12.dp))
    }
}

@Composable
private fun SettingsSheet(
    settings: PrivacySettings,
    onUpdate: ((PrivacySettings) -> PrivacySettings) -> Unit
) {
    LazyColumn(
        modifier = Modifier
            .fillMaxWidth()
            .height(420.dp)
            .padding(horizontal = 18.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        item {
            Text("Privacy & Engine Settings", color = OctaText, fontSize = 18.sp, fontWeight = FontWeight.Bold)
        }

        item {
            SettingToggle("HTTPS-Only Mode", "Upgrade HTTP requests to HTTPS automatically", settings.httpsOnly) { checked ->
                onUpdate { it.copy(httpsOnly = checked) }
            }
        }
        item {
            SettingToggle("Strip Tracking Params", "Remove utm_*, fbclid, gclid, igshid from URLs", settings.stripTrackingParams) { checked ->
                onUpdate { it.copy(stripTrackingParams = checked) }
            }
        }
        item {
            SettingToggle("Screen Privacy (FLAG_SECURE)", "Block screenshots and Android Recents previews", settings.flagSecure) { checked ->
                onUpdate { it.copy(flagSecure = checked) }
            }
        }
        item {
            SettingToggle("VPN Kill Switch", "Block external web loads unless Android VPN is active", settings.requireVpnTunnel) { checked ->
                onUpdate { it.copy(requireVpnTunnel = checked) }
            }
        }

        item {
            Text("DNS-over-HTTPS Resolver", color = OctaMuted, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
            Spacer(modifier = Modifier.height(6.dp))
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                DohProviderOption.entries.forEach { option ->
                    val active = settings.dohProvider == option
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(8.dp))
                            .background(if (active) OctaElevated else OctaBg)
                            .border(1.dp, if (active) OctaTeal else OctaBorder, RoundedCornerShape(8.dp))
                            .clickable { onUpdate { it.copy(dohProvider = option) } }
                            .padding(10.dp),
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Text(option.label, color = OctaText, fontSize = 12.sp)
                        if (active) Text("ACTIVE", color = OctaTeal, fontSize = 11.sp, fontFamily = FontFamily.Monospace)
                    }
                }
            }
        }

        item {
            Text("Default Search Provider", color = OctaMuted, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
            Spacer(modifier = Modifier.height(6.dp))
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                SearchProviderOption.entries.forEach { option ->
                    val active = settings.searchProvider == option
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(8.dp))
                            .background(if (active) OctaElevated else OctaBg)
                            .border(1.dp, if (active) OctaAccent else OctaBorder, RoundedCornerShape(8.dp))
                            .clickable { onUpdate { it.copy(searchProvider = option) } }
                            .padding(10.dp),
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Text(option.label, color = OctaText, fontSize = 12.sp)
                        if (active) Text("SELECTED", color = OctaAccent, fontSize = 11.sp, fontFamily = FontFamily.Monospace)
                    }
                }
            }
        }
    }
}

@Composable
private fun SettingToggle(
    title: String,
    subtitle: String,
    checked: Boolean,
    onCheckedChange: (Boolean) -> Unit
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(10.dp))
            .background(OctaBg)
            .border(1.dp, OctaBorder, RoundedCornerShape(10.dp))
            .padding(horizontal = 12.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Column(modifier = Modifier.weight(1f)) {
            Text(title, color = OctaText, fontSize = 13.sp, fontWeight = FontWeight.Medium)
            Text(subtitle, color = OctaMuted, fontSize = 11.sp)
        }
        Switch(checked = checked, onCheckedChange = onCheckedChange)
    }
}
