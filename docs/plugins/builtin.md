# Built-in plugins

From `@iauti/platform` (also re-exported by `@iauti/platform-react-native`):

| Plugin | Provides | Notes |
|---|---|---|
| `staticConfig({ url, headers?, fetch? })` | configSource | Any HTTPS URL; `{app}` and `{platform}` are replaced. 404 = no manifest. |
| `bundledConfig(manifest)` | configSource | Shipped in the app. |
| `webhookSink({ url, headers?, name?, acceptsAttachments? })` | feedbackSink | POST JSON (spec §11), `Idempotency-Key: <report id>`. 5xx/429/network retried. A JSON reply `{ "threadToken": "…" }` enables threads. |
| `itunesLookup({ country? })` | storeVersion | Public iTunes lookup by bundle id. iOS/macOS only. |
| `memoryPlatform(info, { storage?, openUrl? })` | platform | Tests, scripts, servers. |
| `memoryStorage()` | — | A `KeyValueStorage` in memory. |
| `memorySink(name?)` | feedbackSink | Collects reports in `.reports`. |

From `@iauti/platform-react-native`:

| Plugin | Provides | Notes |
|---|---|---|
| `reactNativePlatform({ storage?, info?, shakeThreshold? })` | platform | See [react-native.md](../react-native.md) for which Expo modules it uses. |
| `mmkvStorage(mmkv)`, `asyncStorage(AsyncStorage)` | — | Storage adapters. |
| `storeReview()` | reviewPresenter | `expo-store-review`. |
| `playUpdates()` | storeVersion | Google Play In-App Updates through `expo-in-app-updates`. Android only; add it after `itunesLookup()`. |
| `mailSink({ to, subject?, name? })` | feedbackSink | Opens the mail composer with the report as text. No attachments. |

Native equivalents: `StaticConfig`, `BundledConfig`, `WebhookSink`, `ITunesLookup` / `PlayUpdateSource`,
`UserDefaultsStorage` / `SharedPreferencesStorage`, `StoreKitReview` / `PlayReviewPresenter`.
