package io.octabrowser.mobile.privacy

import java.net.URI
import java.net.URLEncoder
import java.nio.charset.StandardCharsets

sealed interface NavigationDecision {
    data class Allow(val sanitizedUrl: String, val strippedParamsCount: Int) : NavigationDecision
    data class ConfirmExternalIntent(val rawUrl: String, val scheme: String) : NavigationDecision
    data class BlockUnsafe(val rawUrl: String, val reason: String) : NavigationDecision
}

data class SanitizedUrlResult(
    val url: String,
    val strippedCount: Int
)

object UrlSanitizer {

    private val TRACKING_EXACT_PARAMS = setOf(
        "fbclid",
        "gclid",
        "dclid",
        "msclkid",
        "mc_cid",
        "mc_eid",
        "igshid",
        "si",
        "yclid",
        "ref_src",
        "_hsenc",
        "_hsmi",
        "vero_id",
        "wickedid",
        "twclid"
    )

    private val TRACKING_PREFIXES = listOf("utm_", "oly_", "hsa_")

    private val UNSAFE_SCHEMES = setOf("javascript", "data", "vbscript", "file", "content")

    private val EXTERNAL_INTENT_SCHEMES = setOf(
        "intent",
        "market",
        "tel",
        "sms",
        "mailto",
        "geo",
        "tg",
        "whatsapp"
    )

    fun resolveUserInput(rawInput: String, provider: SearchProviderOption): String {
        val trimmed = rawInput.trim()
        if (trimmed.isEmpty()) {
            return "about:blank"
        }

        if (trimmed.equals("about:blank", ignoreCase = true)) {
            return "about:blank"
        }

        val lower = trimmed.lowercase()
        if (lower.startsWith("https://") || lower.startsWith("http://")) {
            return trimmed
        }

        val looksLikeHost = !trimmed.contains(' ') &&
            trimmed.contains('.') &&
            !trimmed.startsWith('.') &&
            !trimmed.endsWith('.')

        if (looksLikeHost) {
            return "https://$trimmed"
        }

        val encoded = URLEncoder.encode(trimmed, StandardCharsets.UTF_8.name())
        return provider.searchUrlTemplate.replace("%s", encoded)
    }

    fun evaluateNavigation(
        rawUrl: String,
        stripTrackingParams: Boolean,
        httpsOnly: Boolean
    ): NavigationDecision {
        val parsed = try {
            URI(rawUrl.trim())
        } catch (_: Exception) {
            return NavigationDecision.BlockUnsafe(rawUrl, "Malformed URL rejected.")
        }

        val scheme = parsed.scheme?.lowercase() ?: ""
        if (scheme.isEmpty() || UNSAFE_SCHEMES.contains(scheme)) {
            return NavigationDecision.BlockUnsafe(
                rawUrl,
                "Blocked unsafe scheme '$scheme:'."
            )
        }

        if (scheme == "about" && rawUrl.lowercase() == "about:blank") {
            return NavigationDecision.Allow("about:blank", 0)
        }

        if (EXTERNAL_INTENT_SCHEMES.contains(scheme)) {
            return NavigationDecision.ConfirmExternalIntent(rawUrl, scheme)
        }

        if (scheme != "http" && scheme != "https") {
            return NavigationDecision.ConfirmExternalIntent(rawUrl, scheme)
        }

        val isLoopback = parsed.host?.lowercase() in setOf("127.0.0.1", "localhost", "::1")
        val upgraded = if (httpsOnly && scheme == "http" && !isLoopback) {
            URI(
                "https",
                parsed.userInfo,
                parsed.host,
                if (parsed.port == 80) -1 else parsed.port,
                parsed.rawPath,
                parsed.rawQuery,
                parsed.rawFragment
            ).toString()
        } else {
            rawUrl
        }

        return if (stripTrackingParams) {
            val cleaned = stripTrackingQueryParameters(upgraded)
            NavigationDecision.Allow(cleaned.url, cleaned.strippedCount)
        } else {
            NavigationDecision.Allow(upgraded, 0)
        }
    }

    fun stripTrackingQueryParameters(rawUrl: String): SanitizedUrlResult {
        val uri = try {
            URI(rawUrl)
        } catch (_: Exception) {
            return SanitizedUrlResult(rawUrl, 0)
        }

        val query = uri.rawQuery ?: return SanitizedUrlResult(rawUrl, 0)
        if (query.isEmpty()) return SanitizedUrlResult(rawUrl, 0)

        var stripped = 0
        val kept = mutableListOf<String>()
        for (pair in query.split("&")) {
            if (pair.isEmpty()) continue
            val key = pair.substringBefore("=").lowercase()
            val isTrackerParam = TRACKING_EXACT_PARAMS.contains(key) ||
                TRACKING_PREFIXES.any { prefix -> key.startsWith(prefix) }
            if (isTrackerParam) {
                stripped += 1
            } else {
                kept.add(pair)
            }
        }

        if (stripped == 0) {
            return SanitizedUrlResult(rawUrl, 0)
        }

        val rebuilt = URI(
            uri.scheme,
            uri.rawUserInfo,
            uri.host,
            uri.port,
            uri.rawPath,
            if (kept.isEmpty()) null else kept.joinToString("&"),
            uri.rawFragment
        ).toString()

        return SanitizedUrlResult(rebuilt, stripped)
    }

    fun isPunycodeHost(rawUrl: String): Boolean {
        val host = try {
            URI(rawUrl).host ?: rawUrl
        } catch (_: Exception) {
            return false
        }.lowercase()
        return host.split('.').any { it.startsWith("xn--") }
    }

    fun classifyHost(urlOrHost: String): TrackerCategory {
        val host = try {
            URI(urlOrHost).host ?: urlOrHost
        } catch (_: Exception) {
            urlOrHost
        }.lowercase()

        return when {
            host.contains("coinhive") || host.contains("coin-hive") || host.contains("crypto-loot") ||
                host.contains("jsecoin") || host.contains("minero") ->
                TrackerCategory.CRYPTOMINER
            host.contains("doubleclick") || host.contains("adservice") || host.contains("googlesyndication") ->
                TrackerCategory.ADVERTISING
            host.contains("facebook") || host.contains("connect.facebook") || host.contains("platform.twitter") ->
                TrackerCategory.SOCIAL
            host.contains("fingerprint") || host.contains("fpjs") || host.contains("datadome") ||
                host.contains("perimeterx") || host.contains("hotjar") || host.contains("fullstory") ->
                TrackerCategory.FINGERPRINTER
            else -> TrackerCategory.ANALYTICS
        }
    }
}
