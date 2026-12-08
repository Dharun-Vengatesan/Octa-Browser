package io.octabrowser.mobile.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

val OctaBg = Color(0xFF090D16)
val OctaSurface = Color(0xFF111827)
val OctaElevated = Color(0xFF1E293B)
val OctaBorder = Color(0xFF263248)
val OctaText = Color(0xFFF1F5F9)
val OctaMuted = Color(0xFF94A3B8)
val OctaAccent = Color(0xFF38BDF8)
val OctaTeal = Color(0xFF2DD4BF)
val OctaWarning = Color(0xFFF59E0B)
val OctaDanger = Color(0xFFEF4444)

private val OctaDarkScheme = darkColorScheme(
    primary = OctaAccent,
    secondary = OctaTeal,
    tertiary = OctaWarning,
    background = OctaBg,
    surface = OctaSurface,
    surfaceVariant = OctaElevated,
    onPrimary = OctaBg,
    onSecondary = OctaBg,
    onBackground = OctaText,
    onSurface = OctaText,
    onSurfaceVariant = OctaMuted,
    error = OctaDanger,
    outline = OctaBorder
)

@Composable
fun OctaMobileTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = OctaDarkScheme,
        content = content
    )
}
