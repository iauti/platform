# @iauti/platform-cloud

Connects the IAUTI Platform SDK to IAUTI Platform Cloud or a
[self-hosted IAUTI Platform server](https://github.com/iauti/platform/blob/main/docs/self-hosting.md) with one public project key: the
manifest, feedback reports, reply threads and install check-ins (`identify`).

## Install

```bash
npm install @iauti/platform-cloud @iauti/platform-react-native
```

`@iauti/platform` is a peer dependency; `@iauti/platform-react-native` brings it.

## Quick start

```ts
import { createPlatform, reactNativePlatform, updates, feedback } from '@iauti/platform-react-native';
import { platformCloud } from '@iauti/platform-cloud';

export const ops = createPlatform({ app: 'my-app' })
  .use(reactNativePlatform())
  .use(platformCloud({ key: 'ipk_…' })) // public project key from the dashboard
  .with(updates()).with(feedback());
```

Docs: [IAUTI Platform Cloud and `identify`](https://github.com/iauti/platform/blob/main/docs/cloud.md) · [Repository](https://github.com/iauti/platform)

MIT licensed.
