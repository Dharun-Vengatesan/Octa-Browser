# OCTA Mobile (Android) — Privacy-Headed Browser

Native Kotlin + Jetpack Compose + Mozilla `GeckoView` Android browser focused strictly on privacy (excludes local AI & voice runtimes to keep APK footprint small and battery-efficient).

See [MOBILE_ANDROID_ARCHITECTURE.md](../../docs/MOBILE_ANDROID_ARCHITECTURE.md) for the full design specification.

## Build Requirements
- JDK 17+
- Android SDK (`compileSdk = 35`, `minSdk = 29`)
- Gradle `8.11.1` (or Android Studio Ladybug / Meerkat+)

## Build & Test Commands
```bash
cd apps/mobile-android
gradle testDebugUnitTest assembleDebug
```

Debug APK output: `apps/mobile-android/app/build/outputs/apk/debug/app-debug.apk`.
Automated CI builds are also configured in `.github/workflows/android-mobile.yml`.
