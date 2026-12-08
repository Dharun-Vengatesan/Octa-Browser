package io.octabrowser.mobile.browser

import android.content.Context
import io.octabrowser.mobile.privacy.DohProviderOption
import io.octabrowser.mobile.privacy.PrivacySettings
import org.mozilla.geckoview.ContentBlocking
import org.mozilla.geckoview.GeckoRuntime
import org.mozilla.geckoview.GeckoRuntimeSettings

/**
 * Configures and owns the isolated Mozilla GeckoRuntime with OCTA's hardened defaults:
 * - Strict Enhanced Tracking Protection & Total Cookie Protection
 * - Configurable DNS-over-HTTPS (TRR)
 * - HTTPS-Only enforcement
 * - Anti-fingerprinting defaults where supported by runtime
 */
class GeckoEngineManager(
    context: Context,
    initialSettings: PrivacySettings
) {
    val runtime: GeckoRuntime = GeckoRuntime.create(
        context.applicationContext,
        buildRuntimeSettings(initialSettings)
    )

    fun applyPrivacySettings(settings: PrivacySettings) {
        val rtSettings = runtime.settings

        val cb = rtSettings.contentBlocking
        cb.setEnhancedTrackingProtectionLevel(ContentBlocking.EtpLevel.STRICT)
        cb.setCookieBehavior(ContentBlocking.CookieBehavior.ACCEPT_FIRST_PARTY_AND_ISOLATE_OTHERS)
        cb.setStrictSocialTrackingProtection(true)

        rtSettings.setAllowInsecureConnections(
            if (settings.httpsOnly) {
                GeckoRuntimeSettings.HTTPS_ONLY
            } else {
                GeckoRuntimeSettings.ALLOW_ALL
            }
        )

        if (settings.dohProvider == DohProviderOption.SYSTEM || settings.dohProvider.trrUri.isBlank()) {
            rtSettings.setTrustedRecursiveResolverMode(GeckoRuntimeSettings.TRR_MODE_OFF)
        } else {
            rtSettings.setTrustedRecursiveResolverMode(GeckoRuntimeSettings.TRR_MODE_ONLY)
            rtSettings.setTrustedRecursiveResolverUri(settings.dohProvider.trrUri)
        }
    }

    private fun buildRuntimeSettings(settings: PrivacySettings): GeckoRuntimeSettings {
        val contentBlocking = ContentBlocking.Settings.Builder()
            .enhancedTrackingProtectionLevel(ContentBlocking.EtpLevel.STRICT)
            .cookieBehavior(ContentBlocking.CookieBehavior.ACCEPT_FIRST_PARTY_AND_ISOLATE_OTHERS)
            .strictSocialTrackingProtection(true)
            .antiTracking(ContentBlocking.AntiTracking.STRICT)
            .safeBrowsing(ContentBlocking.SafeBrowsing.NONE)
            .build()

        val builder = GeckoRuntimeSettings.Builder()
            .contentBlocking(contentBlocking)
            .consoleOutput(false)
            .javaScriptEnabled(true)
            .preferredColorScheme(GeckoRuntimeSettings.COLOR_SCHEME_DARK)
            .allowInsecureConnections(
                if (settings.httpsOnly) {
                    GeckoRuntimeSettings.HTTPS_ONLY
                } else {
                    GeckoRuntimeSettings.ALLOW_ALL
                }
            )

        if (settings.dohProvider != DohProviderOption.SYSTEM && settings.dohProvider.trrUri.isNotBlank()) {
            builder
                .trustedRecursiveResolverMode(GeckoRuntimeSettings.TRR_MODE_ONLY)
                .trustedRecursiveResolverUri(settings.dohProvider.trrUri)
        } else {
            builder.trustedRecursiveResolverMode(GeckoRuntimeSettings.TRR_MODE_OFF)
        }

        return builder.build()
    }
}
