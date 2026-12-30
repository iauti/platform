---
'@iauti/platform': minor
'@iauti/platform-react-native': minor
'@iauti/platform-cloud': minor
---

`@iauti/platform-cloud` talks to IAUTI Platform Cloud on its own domain by default (`https://api.iautilabs.com/functions/v1/platform-api`); `host` still overrides it. React Native ships `<UpdatePrompt />`, the ready-made update UI (recommended: a dialog with Update and Later; required and block: a full-screen modal), in en, de, ro and ru like the native SDKs. Without a `storage` option it now falls back to `@react-native-async-storage/async-storage` (Expo Go) when react-native-mmkv is missing, and warns once in release builds too when only memory is left. Update opens the app's own store page when the manifest has no `storeUrl`: `market://` then the Play website on Android, `itms-apps://apps.apple.com/app/id<appStoreId>` on iOS (new `AppInfo.appStoreId`, read from `expoConfig.ios.appStoreUrl` in React Native). A tapped update reminder without a store link does the same: `openStoreFromNotification(payload)` opens the app's own store page, and `openUpdateFromNotification` takes a list of fallback links tried in order.
