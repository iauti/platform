---
'@iauti/platform': patch
---

The Swift and Kotlin UI modules ship their own text in English, German, Romanian and Russian: a String Catalog in `IautiPlatformUI` and `iauti_platform_*` string resources in `com.iautilabs.platform:ui`, following the app's language. The strings types still take your own text; on Android an empty field now means the SDK's text, and `platformNotices`/`PlatformNotices` take an optional close label.
