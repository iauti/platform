/**
 * Update reminders by push (spec §13) in React Native: a tap on the reminder opens the store.
 * Works with any push library; pass the payload it hands you (`remoteMessage` from React Native
 * Firebase, `response.notification.request.content.data` from expo-notifications, the APNs
 * `userInfo`).
 */
import { Linking } from 'react-native';
import { openUpdateFromNotification } from '@iauti/platform';

/**
 * Opens the store for an update reminder the user tapped. `fallbackUrl` (your store page) is used
 * when the payload has no store link. Returns false when the notification is not an update
 * reminder, so your own handler can take it.
 */
export function openStoreFromNotification(payload: unknown, fallbackUrl?: string): Promise<boolean> {
  return openUpdateFromNotification(payload, (url) => Linking.openURL(url), fallbackUrl);
}
