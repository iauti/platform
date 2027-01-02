# Keep Firebase Remote Config

Many apps already force updates with a Remote Config parameter such as `min_version` and some code
that compares it on launch. You can keep Remote Config as the place you publish from: the SDK
reads its manifest from one Remote Config parameter, and does the rest on the device.

React Native / JS only for now. Swift and Kotlin have no Remote Config source yet; on native, put the
same JSON in a static file (`StaticConfig(url:)`, see [hosting.md](hosting.md)).

## What you get on top of a `min_version` parameter

| | `min_version` + your own code | With the SDK |
|---|---|---|
| Required update | yes | yes, per platform, with a ready-made screen (`<UpdatePrompt />`) |
| Recommended update with "Later" | write it | built in, "Later" remembered until the rule or text changes |
| Kill switch for one broken build | write it | a rule with `"outcome": "block"` |
| Target by OS version, region, TestFlight, rollout % | write it | rules in the same JSON |
| Don't ask for an update the store doesn't serve yet, or that the OS can't install | rarely | yes: `minOs`, and the store's answer with `.use(itunesLookup())` (iOS) and `.use(playUpdates())` (Android) |
| Offline or slow network | depends | cached on the device, never blocks more than 1.5 s at start |
| Text in the user's language | write it | per locale in the manifest, SDK text in en, de, ro, ru |

## Set up

1. In the Firebase console, add a Remote Config parameter **`platform_manifest`** of type
   **String** (JSON), with the manifest as its value:

   ```json
   {
     "schemaVersion": 1,
     "app": "myapp",
     "manifestVersion": 1,
     "platforms": {
       "ios":     { "minimum": "1.0.0", "latest": "1.2.0" },
       "android": { "minimum": "1.0.0", "latest": "1.2.0" }
     }
   }
   ```

2. Install and add the plugin:

   ```bash
   npx expo install @iauti/platform-react-native @iauti/platform-firebase react-native-mmkv
   ```

   ```tsx
   import remoteConfig from '@react-native-firebase/remote-config';
   import { firebaseRemoteConfig } from '@iauti/platform-firebase';
   import { createPlatform, reactNativePlatform, updates, startPlatform } from '@iauti/platform-react-native';

   await remoteConfig().setConfigSettings({ minimumFetchIntervalMillis: 5 * 60 * 1000 }); // see below

   export const ops = createPlatform({ app: 'myapp' })
     .use(reactNativePlatform())
     .use(firebaseRemoteConfig(remoteConfig(), { param: 'platform_manifest' }))
     .with(updates());

   startPlatform(ops);
   ```

3. Render `<UpdatePrompt />` inside `<PlatformProvider ops={ops}>`, as in the
   [10-minute guide](quickstart-updates.md#react-native--expo).

## The fetch interval

Remote Config caches fetched values for **12 hours by default**. Until that passes, a new rule or a
kill switch does not reach the app. Lower `minimumFetchIntervalMillis` (5 minutes above). Firebase
throttles very short intervals in production, so a few minutes is a safe floor.

## Moving from `min_version`

Keep the old parameter until every version that reads it is gone, and set the same value as the
manifest's `minimum`. New versions read only `platform_manifest`. Once your oldest supported version
uses the SDK, delete `min_version`.

## Feedback in Firestore

The same package stores feedback reports in Firestore and screenshots in Storage:
`firestoreSink(firestore())` and `firebaseStorageAttachments(storage())`. Security rules and the
modular web SDK are in [plugins/firebase.md](plugins/firebase.md).
