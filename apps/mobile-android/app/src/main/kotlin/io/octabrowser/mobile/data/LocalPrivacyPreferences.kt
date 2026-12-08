package io.octabrowser.mobile.data

import android.content.Context
import android.content.SharedPreferences
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import io.octabrowser.mobile.privacy.DohProviderOption
import io.octabrowser.mobile.privacy.PrivacySettings
import io.octabrowser.mobile.privacy.SearchProviderOption
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/**
 * Persists user privacy settings strictly on-device inside AES-256-GCM
 * EncryptedSharedPreferences backed by Android Keystore. Cloud backup is disabled.
 */
class LocalPrivacyPreferences(context: Context) {

    private val prefs: SharedPreferences = createEncryptedPrefs(context)
    private val _settings = MutableStateFlow(readSettings())
    val settings: StateFlow<PrivacySettings> = _settings.asStateFlow()

    fun update(transform: (PrivacySettings) -> PrivacySettings) {
        val next = transform(_settings.value)
        _settings.value = next
        prefs.edit()
            .putString(KEY_SEARCH_PROVIDER, next.searchProvider.name)
            .putString(KEY_DOH_PROVIDER, next.dohProvider.name)
            .putBoolean(KEY_HTTPS_ONLY, next.httpsOnly)
            .putBoolean(KEY_RESIST_FP, next.resistFingerprinting)
            .putBoolean(KEY_FLAG_SECURE, next.flagSecure)
            .putBoolean(KEY_WEBRTC_LOCK, next.webRtcIpLock)
            .putBoolean(KEY_STRIP_PARAMS, next.stripTrackingParams)
            .putBoolean(KEY_REQUIRE_VPN, next.requireVpnTunnel)
            .apply()
    }

    fun clearAll() {
        prefs.edit().clear().apply()
        _settings.value = PrivacySettings()
    }

    private fun readSettings(): PrivacySettings {
        val searchName = prefs.getString(KEY_SEARCH_PROVIDER, SearchProviderOption.DUCKDUCKGO.name)
        val dohName = prefs.getString(KEY_DOH_PROVIDER, DohProviderOption.QUAD9.name)

        return PrivacySettings(
            searchProvider = runCatching { SearchProviderOption.valueOf(searchName ?: "") }
                .getOrDefault(SearchProviderOption.DUCKDUCKGO),
            dohProvider = runCatching { DohProviderOption.valueOf(dohName ?: "") }
                .getOrDefault(DohProviderOption.QUAD9),
            httpsOnly = prefs.getBoolean(KEY_HTTPS_ONLY, true),
            resistFingerprinting = prefs.getBoolean(KEY_RESIST_FP, true),
            flagSecure = prefs.getBoolean(KEY_FLAG_SECURE, true),
            webRtcIpLock = prefs.getBoolean(KEY_WEBRTC_LOCK, true),
            stripTrackingParams = prefs.getBoolean(KEY_STRIP_PARAMS, true),
            requireVpnTunnel = prefs.getBoolean(KEY_REQUIRE_VPN, false)
        )
    }

    private fun createEncryptedPrefs(context: Context): SharedPreferences {
        val masterKey = MasterKey.Builder(context)
            .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
            .build()

        return EncryptedSharedPreferences.create(
            context,
            "octa_privacy_prefs",
            masterKey,
            EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
            EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
        )
    }

    companion object {
        private const val KEY_SEARCH_PROVIDER = "search_provider"
        private const val KEY_DOH_PROVIDER = "doh_provider"
        private const val KEY_HTTPS_ONLY = "https_only"
        private const val KEY_RESIST_FP = "resist_fp"
        private const val KEY_FLAG_SECURE = "flag_secure"
        private const val KEY_WEBRTC_LOCK = "webrtc_lock"
        private const val KEY_STRIP_PARAMS = "strip_params"
        private const val KEY_REQUIRE_VPN = "require_vpn"
    }
}
