# @iauti/platform-react-native

IAUTI Platform for React Native and Expo: decide which app versions may run, show notices, collect
feedback with screenshots, and ask for a store review at the right moment. No native code of its
own: every device capability comes from an Expo module if the app has it, so it works in Expo Go,
dev clients and bare apps. Includes and re-exports [`@iauti/platform`](https://www.npmjs.com/package/@iauti/platform).

## Install

```bash
npm install @iauti/platform-react-native react-native-mmkv
# Expo Go has no MMKV: there state goes to AsyncStorage instead
npx expo install @react-native-async-storage/async-storage
# optional, each turns a feature on when installed:
npx expo install expo-application expo-constants expo-localization expo-store-review expo-sensors \
  react-native-view-shot
```

Without MMKV or AsyncStorage, state (cached manifest, install id) is kept in memory only and every
launch counts as a new install; the SDK warns about it once, in release builds too.

## Quick start

```tsx
import { createPlatform, reactNativePlatform, staticConfig, mailSink, storeReview,
         updates, notices, feedback, review, PlatformProvider, UpdatePrompt } from '@iauti/platform-react-native';

export const ops = createPlatform({ app: 'my-app' })
  .use(reactNativePlatform())
  .use(staticConfig({ url: 'https://example.com/platform/my-app.json' }))
  .use(mailSink({ to: 'support@example.com' }))
  .use(storeReview())
  .with(updates()).with(notices()).with(feedback()).with(review());

void ops.start(); // don't await before the first render

export default function Layout() {
  return (
    <PlatformProvider ops={ops}>
      <App />
      {/* recommended: dialog with Update / Later; required, block: full screen */}
      <UpdatePrompt />
    </PlatformProvider>
  );
}

// Or your own UI: const update = useUpdate(); // outcome, text, dismiss(), openStore()

await ops.review.moment('export_done');
```

Backends are plugins: [`@iauti/platform-cloud`](https://www.npmjs.com/package/@iauti/platform-cloud),
[`@iauti/platform-supabase`](https://www.npmjs.com/package/@iauti/platform-supabase),
[`@iauti/platform-firebase`](https://www.npmjs.com/package/@iauti/platform-firebase),
[`@iauti/platform-sentry`](https://www.npmjs.com/package/@iauti/platform-sentry).

## Update reminders by push

Give `startPlatform` your push library's token, and the dashboard can remind outdated installs to
update. It sends the current token, every change, and clears it when it goes away; it never asks
for permission:

```ts
import { startPlatform } from '@iauti/platform-react-native';
import { OneSignal } from 'react-native-onesignal';

startPlatform(ops, {
  push: {
    type: Platform.OS === 'ios' ? 'apns' : 'fcm', // the raw token OneSignal registered
    current: () => OneSignal.User.pushSubscription.getTokenAsync(),
    subscribe: (send) => OneSignal.User.pushSubscription.addEventListener('change', (e) => send(e.current.token ?? null)),
  },
});
```

(`syncPushToken(ops, source)` does the same outside React Native.) Or pass the token to `identify`
yourself. On a tap, hand the payload to `openStoreFromNotification`:

```ts
import { openStoreFromNotification } from '@iauti/platform-react-native';

await ops.identify({ pushToken, pushTokenType: 'expo' }); // or 'apns' / 'fcm'

// expo-notifications
Notifications.addNotificationResponseReceivedListener((r) =>
  openStoreFromNotification(r.notification.request.content.data));
// React Native Firebase
messaging().onNotificationOpenedApp((m) => openStoreFromNotification(m));
```

Without a store link in the reminder it opens this app's own store page: the Play page from the
package name, the App Store page from `ios.appStoreUrl` in app.json. Pass a URL as the second
argument to open another page. It returns `false` for any other notification, so your own handler
can take it.

## Docs

[React Native and Expo guide](https://github.com/iauti/platform/blob/main/docs/react-native.md) · [Concepts](https://github.com/iauti/platform/blob/main/docs/concepts.md) ·
[Repository](https://github.com/iauti/platform)

MIT licensed.
