---
"@iauti/platform": minor
"@iauti/platform-react-native": minor
---

Android no longer has to ask for an update Google Play does not have yet. `playUpdates()` (React Native, with `expo-in-app-updates`) and `playUpdatePlugin(context)` (Kotlin, new artifact `com.iautilabs.platform:update`) ask Play In-App Updates, and a recommended or required update waits until Play has one for this device and account. When Play cannot tell, the manifest decides alone. `updates.check()` now asks the store again while an update is held back; before, the first "not ready" answer stuck until the next launch.

With a store source installed, a recommended or required update now waits for the store's first answer (at most 3 s in TypeScript) in every SDK, so a prompt no longer shows and vanishes. `block` still shows at once. TypeScript also asks the store when the manifest comes from the cache (not modified), and Swift asks again on refresh while an update is held back.
