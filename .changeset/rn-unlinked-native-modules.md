---
'@iauti/platform-react-native': patch
---

Release builds no longer crash on start when an optional Expo module's JavaScript is installed but
its native side is not linked (common in monorepos, or when another package pulls it in): the
platform now checks that `expo-application`, `expo-localization`, `expo-sensors`,
`expo-store-review` and `react-native-view-shot` are registered natively before loading them.
