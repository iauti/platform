/**
 * Update reminders by push (spec §13) in React Native: a tap on the reminder opens the store.
 * Works with any push library; pass the payload it hands you (`remoteMessage` from React Native
 * Firebase, `response.notification.request.content.data` from expo-notifications, the APNs
 * `userInfo`).
 */
import { Linking } from 'react-native';
import { openUpdateFromNotification } from '@iauti/platform';
import { deviceStoreLinks } from './platform';

/**
 * Opens the store for an update reminder the user tapped. Without a store link in the payload it
 * opens `fallbackUrl`, else this app's own store page: the Play page from the package name, the
 * App Store page from `ios.appStoreUrl` in app.json. Returns false when the notification is not an
 * update reminder, so your own handler can take it.
 */
export function openStoreFromNotification(payload: unknown, fallbackUrl?: string): Promise<boolean> {
  return openUpdateFromNotification(payload, (url) => Linking.openURL(url), fallbackUrl ?? deviceStoreLinks());
}

