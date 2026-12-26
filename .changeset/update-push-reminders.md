---
'@iauti/platform': minor
'@iauti/platform-react-native': minor
---

Update reminders by push: `identify({ pushTokenType })` says which service issued the token
(`apns`, `fcm`, `expo`), and `updateFromNotification` / `openUpdateFromNotification` (React
Native: `openStoreFromNotification`) open the store when the user taps an update reminder.
