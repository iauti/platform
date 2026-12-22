# @iauti/platform-firebase

Firebase for the IAUTI Platform SDK: the manifest from Remote Config, feedback reports in
Firestore, screenshots in Storage. No dependency on Firebase: the shapes match
`@react-native-firebase/*` directly; the modular web SDK works through small wrappers.

## Install

```bash
npm install @iauti/platform-firebase
```

`@iauti/platform` is a peer dependency (`@iauti/platform-react-native` brings it).

## Quick start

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

Docs: [Firebase plugin, security rules, web SDK](https://github.com/iauti/platform/blob/main/docs/plugins/firebase.md) ·
[Repository](https://github.com/iauti/platform)

MIT licensed.
