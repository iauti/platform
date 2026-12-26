# @iauti/platform-react-native

IAUTI Platform for React Native and Expo: decide which app versions may run, show notices, collect
feedback with screenshots, and ask for a store review at the right moment. No native code of its
own: every device capability comes from an Expo module if the app has it, so it works in Expo Go,
dev clients and bare apps. Includes and re-exports [`@iauti/platform`](https://www.npmjs.com/package/@iauti/platform).

## Install

```bash
npm install @iauti/platform-react-native
# optional, each turns a feature on when installed:
npx expo install expo-application expo-constants expo-localization expo-store-review expo-sensors \
  react-native-mmkv react-native-view-shot
```

## Quick start

```tsx
import { createPlatform, reactNativePlatform, staticConfig, mailSink, storeReview,
         updates, notices, feedback, review, PlatformProvider, useUpdate } from '@iauti/platform-react-native';

export const ops = createPlatform({ app: 'my-app' })
  .use(reactNativePlatform())
  .use(staticConfig({ url: 'https://example.com/platform/my-app.json' }))
  .use(mailSink({ to: 'support@example.com' }))
  .use(storeReview())
  .with(updates()).with(notices()).with(feedback()).with(review());

void ops.start(); // don't await before the first render

export default function Layout() {
  return <PlatformProvider ops={ops}><App /></PlatformProvider>;
}

function UpdateBanner() {
  const update = useUpdate(); // outcome, text, dismiss(), openStore()
  return update.visible ? <Banner {...update.text} onPress={update.openStore} /> : null;
}

await ops.review.moment('export_done');
```

Backends are plugins: [`@iauti/platform-cloud`](https://www.npmjs.com/package/@iauti/platform-cloud),
[`@iauti/platform-supabase`](https://www.npmjs.com/package/@iauti/platform-supabase),
[`@iauti/platform-firebase`](https://www.npmjs.com/package/@iauti/platform-firebase),
[`@iauti/platform-sentry`](https://www.npmjs.com/package/@iauti/platform-sentry).

## Update reminders by push

Pass the push token (and, when you know it, its type) to `identify`. The dashboard can then remind
outdated installs to update; on a tap, hand the payload to `openStoreFromNotification`:

```ts
import { openStoreFromNotification } from '@iauti/platform-react-native';

await ops.identify({ pushToken, pushTokenType: 'expo' }); // or 'apns' / 'fcm'

// expo-notifications
Notifications.addNotificationResponseReceivedListener((r) =>
  openStoreFromNotification(r.notification.request.content.data, myStorePage));
// React Native Firebase
messaging().onNotificationOpenedApp((m) => openStoreFromNotification(m, myStorePage));
```

It returns `false` for any other notification, so your own handler can take it.

## Docs

[React Native and Expo guide](https://github.com/iauti/platform/blob/main/docs/react-native.md) · [Concepts](https://github.com/iauti/platform/blob/main/docs/concepts.md) ·
[Repository](https://github.com/iauti/platform)

MIT licensed.
