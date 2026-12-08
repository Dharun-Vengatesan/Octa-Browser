package io.octabrowser.mobile.privacy

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import java.util.concurrent.atomic.AtomicLong

class PrivacyInspectorStore {

    private val _state = MutableStateFlow(PrivacyTelemetryState())
    val state: StateFlow<PrivacyTelemetryState> = _state.asStateFlow()

    private val eventIdGen = AtomicLong(1L)

    fun recordBlockedTracker(urlOrHost: String, category: TrackerCategory) {
        val host = urlOrHost.substringAfter("://").substringBefore("/").ifBlank { urlOrHost }
        val entry = BlockedEventEntry(
            id = eventIdGen.getAndIncrement(),
            host = host,
            category = category,
            timestampMs = System.currentTimeMillis()
        )
        _state.update { current ->
            val nextCategoryCounts = current.categoryCounts.toMutableMap()
            nextCategoryCounts[category] = (nextCategoryCounts[category] ?: 0) + 1
            val nextCookieCount = if (category == TrackerCategory.COOKIE_PARTITION) {
                current.partitionedCookiesCount + 1
            } else {
                current.partitionedCookiesCount
            }
            current.copy(
                blockedTrackersCount = current.blockedTrackersCount + 1,
                partitionedCookiesCount = nextCookieCount,
                categoryCounts = nextCategoryCounts,
                recentBlocked = (listOf(entry) + current.recentBlocked).take(40)
            )
        }
    }

    fun recordStrippedParams(count: Int) {
        if (count <= 0) return
        _state.update { current ->
            current.copy(strippedParamsCount = current.strippedParamsCount + count)
        }
    }

    fun recordHttpsUpgrade() {
        _state.update { current ->
            current.copy(upgradedHttpsCount = current.upgradedHttpsCount + 1)
        }
    }

    fun recordBlockedExternalIntent() {
        _state.update { current ->
            current.copy(blockedIntentCount = current.blockedIntentCount + 1)
        }
    }

    fun updateEnvironmentStatus(vpnActive: Boolean, dohLabel: String) {
        _state.update { current ->
            current.copy(
                vpnActive = vpnActive,
                dohLabel = dohLabel
            )
        }
    }

    fun clearSessionTelemetry() {
        _state.update { current ->
            PrivacyTelemetryState(
                vpnActive = current.vpnActive,
                dohLabel = current.dohLabel,
                engineIsolationStatus = current.engineIsolationStatus
            )
        }
    }
}
