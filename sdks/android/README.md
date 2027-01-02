# IAUTI Platform Android / Kotlin SDK

Modules: `:core` (pure Kotlin/JVM), `:cloud` (IAUTI Platform Cloud client, JVM), `:android`, `:review` (Play In-App Review), `:update` (Play In-App Updates check), `:sentry`,
`:ui` (Compose prompts, feedback form and formatted text).
Docs: [docs/android.md](../../docs/android.md). Contract: [spec/README.md](../../spec/README.md).

```sh
./gradlew :core:test :cloud:test :sentry:test   # conformance + runtime + cloud tests (JVM)
./gradlew test                                   # all of them, plus :android, :update and :ui unit tests
./gradlew :android:assembleRelease :review:assembleRelease :update:assembleRelease
./gradlew publishToMavenLocal            # com.iautilabs.platform:*:<version> into ~/.m2, for local testing
./gradlew centralBundle                  # signed Maven Central bundle, see PUBLISHING.md
```

Needs JDK 17 and, for the Android modules, an Android SDK (`local.properties` with `sdk.dir`).

Update reminders by push: `identify(pushToken = token, pushTokenType = PushTokenType.FCM)`, and
`PlayStoreUrl.openUpdateReminder(context, data)` on a tap (see [docs/android.md](../../docs/android.md)).
