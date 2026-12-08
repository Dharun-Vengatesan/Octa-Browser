package io.octabrowser.mobile.privacy

enum class SearchProviderOption(
    val label: String,
    val searchUrlTemplate: String,
    val disclosure: String
) {
    DUCKDUCKGO(
        label = "DuckDuckGo",
        searchUrlTemplate = "https://duckduckgo.com/?q=%s",
        disclosure = "Queries sent directly to DuckDuckGo without cross-site ad profiling."
    ),
    BRAVE(
        label = "Brave Search",
        searchUrlTemplate = "https://search.brave.com/search?q=%s",
        disclosure = "Independent search index; queries sent directly to Brave Search."
    ),
    STARTPAGE(
        label = "Startpage",
        searchUrlTemplate = "https://www.startpage.com/do/search?query=%s",
        disclosure = "Proxied search queries without forwarding personal tracking cookies."
    )
}

enum class DohProviderOption(
    val label: String,
    val trrUri: String
) {
    CLOUDFLARE(
        label = "Cloudflare (1.1.1.1)",
        trrUri = "https://mozilla.cloudflare-dns.com/dns-query"
    ),
    QUAD9(
        label = "Quad9 Malware+DNS",
        trrUri = "https://dns.quad9.net/dns-query"
    ),
    MULLVAD(
        label = "Mullvad Ad/Tracker DoH",
        trrUri = "https://adblock.dns.mullvad.net/dns-query"
    ),
    SYSTEM(
        label = "System DNS (Less Private)",
        trrUri = ""
    )
}

enum class TrackerCategory(val label: String) {
    ADVERTISING("Advertising"),
    ANALYTICS("Analytics"),
    SOCIAL("Social"),
    CRYPTOMINER("Cryptominer"),
    FINGERPRINTER("Fingerprinter"),
    COOKIE_PARTITION("Cookie Guard")
}

data class PrivacySettings(
    val searchProvider: SearchProviderOption = SearchProviderOption.DUCKDUCKGO,
    val dohProvider: DohProviderOption = DohProviderOption.QUAD9,
    val httpsOnly: Boolean = true,
    val resistFingerprinting: Boolean = true,
    val flagSecure: Boolean = true,
    val webRtcIpLock: Boolean = true,
    val stripTrackingParams: Boolean = true,
    val requireVpnTunnel: Boolean = false
)

data class BlockedEventEntry(
    val id: Long,
    val host: String,
    val category: TrackerCategory,
    val timestampMs: Long
)

data class PrivacyTelemetryState(
    val blockedTrackersCount: Int = 0,
    val strippedParamsCount: Int = 0,
    val partitionedCookiesCount: Int = 0,
    val upgradedHttpsCount: Int = 0,
    val blockedIntentCount: Int = 0,
    val categoryCounts: Map<TrackerCategory, Int> = emptyMap(),
    val recentBlocked: List<BlockedEventEntry> = emptyList(),
    val vpnActive: Boolean = false,
    val dohLabel: String = DohProviderOption.QUAD9.label,
    val engineIsolationStatus: String = "GeckoView Strict ETP + Total Cookie Protection"
)

data class PendingExternalIntent(
    val url: String,
    val scheme: String
)
