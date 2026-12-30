# Firebase

`@iauti/platform-firebase` has no dependency on Firebase. The shapes match
`@react-native-firebase/*` directly; for the modular web SDK, wrap the functions as shown below.

```ts
import remoteConfig from '@react-native-firebase/remote-config';
import firestore from '@react-native-firebase/firestore';
import storage from '@react-native-firebase/storage';
import { firebaseRemoteConfig, firestoreSink, firebaseStorageAttachments } from '@iauti/platform-firebase';

ops
  .use(firebaseRemoteConfig(remoteConfig(), { param: 'platform_manifest' }))
  .use(firestoreSink(firestore(), { collection: 'platform_reports' }))
  .use(firebaseStorageAttachments(storage()));
```

| Plugin | Provides | Notes |
|---|---|---|
| `firebaseRemoteConfig(rc, { param?, fetch? })` | configSource | One **string** parameter holding the manifest JSON. `fetchAndActivate()` runs inside the 1.5 s budget. React Native / JS only; Swift and Kotlin have no Remote Config source yet. |
| `firestoreSink(db, { collection?, acceptsAttachments? })` | feedbackSink | One document per report id (`doc(id).set`), so retries never duplicate. `unavailable` / `deadline-exceeded` / network errors are retried. |
| `firebaseStorageAttachments(storage, { prefix? })` | attachmentStore | `platform/reports/<id>/<file>`; the report gets the download URL. |

## Security rules

```
// Firestore: devices may create reports and repeat the same write (a retry), never read them.
match /databases/{db}/documents/platform_reports/{id} {
  allow create: if request.resource.data.id == id
                && request.resource.data.message is string
                && request.resource.data.message.size() <= 8000;
  allow update: if request.resource.data == resource.data;   // the identical retry
  allow read, delete: if false;
}
// Storage
match /b/{bucket}/o/platform/reports/{id}/{file} {
  allow create: if request.resource.size < 8 * 1024 * 1024;
  allow read: if false;
}
```

## Modular web SDK

```ts
import { fetchAndActivate, getValue, getRemoteConfig } from 'firebase/remote-config';
import { doc, getFirestore, setDoc } from 'firebase/firestore';

const rc = getRemoteConfig(app);
const db = getFirestore(app);
ops
  .use(firebaseRemoteConfig({ fetchAndActivate: () => fetchAndActivate(rc), getValue: (k) => getValue(rc, k) }))
  .use(firestoreSink({ collection: (c) => ({ doc: (id) => ({ set: (data) => setDoc(doc(db, c, id), data) }) }) }));
```

## Fetch interval

Remote Config caches fetched values for `minimumFetchIntervalMillis`, **12 hours by default**. Until
that passes, `fetchAndActivate()` returns the cached manifest, so a new rule or a kill switch can take
up to 12 hours to reach an app. Lower it for the manifest, for example to 5 minutes:

```ts
await remoteConfig().setConfigSettings({ minimumFetchIntervalMillis: 5 * 60 * 1000 });
```

Firebase throttles very short intervals in production; a few minutes is a safe floor.

