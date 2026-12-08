package io.octabrowser.mobile

import android.content.Intent
import android.os.Bundle
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import io.octabrowser.mobile.ui.OctaMobileBrowserApp
import io.octabrowser.mobile.ui.theme.OctaMobileTheme

class MainActivity : ComponentActivity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()

        val app = application as OctaMobileApp
        applyScreenPrivacyFlag(app.preferences.settings.value.flagSecure)

        handleIncomingViewIntent(intent, app)

        onBackPressedDispatcher.addCallback(
            this,
            object : OnBackPressedCallback(true) {
                override fun handleOnBackPressed() {
                    if (!app.tabManager.goBack()) {
                        isEnabled = false
                        onBackPressedDispatcher.onBackPressed()
                    }
                }
            }
        )

        setContent {
            OctaMobileTheme {
                OctaMobileBrowserApp(
                    app = app,
                    onFlagSecureChanged = { enabled -> applyScreenPrivacyFlag(enabled) }
                )
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        val app = application as OctaMobileApp
        handleIncomingViewIntent(intent, app)
    }

    private fun handleIncomingViewIntent(intent: Intent?, app: OctaMobileApp) {
        val dataUrl = intent?.dataString ?: return
        if (intent.action == Intent.ACTION_VIEW && (dataUrl.startsWith("https://") || dataUrl.startsWith("http://"))) {
            app.tabManager.createTab(dataUrl, activate = true)
        }
    }

    private fun applyScreenPrivacyFlag(enabled: Boolean) {
        if (enabled) {
            window.setFlags(
                WindowManager.LayoutParams.FLAG_SECURE,
                WindowManager.LayoutParams.FLAG_SECURE
            )
        } else {
            window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
        }
    }
}
