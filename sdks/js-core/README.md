# @iauti/platform

The IAUTI Platform core in pure TypeScript, with no dependencies: update rules (minimum / latest
version, kill switch, rollouts), notices, feedback with an offline queue, store review moments, and
the plugin API every backend plugs into. Runs anywhere JavaScript runs.

For a React Native or Expo app install
[`@iauti/platform-react-native`](https://www.npmjs.com/package/@iauti/platform-react-native)
instead: it includes this package and re-exports everything from it.

## Install

```bash
npm install @iauti/platform
```

## Quick start

```ts
import { createPlatform, memoryPlatform, staticConfig, webhookSink,
         updates, notices, feedback } from '@iauti/platform';

const ops = createPlatform({ app: 'my-app' })
  .use(memoryPlatform({ platform: 'web', version: '1.4.0' })) // or your own platform plugin
  .use(staticConfig({ url: 'https://example.com/platform/my-app.json' }))
  .use(webhookSink({ url: 'https://example.com/feedback' }))
  .with(updates()).with(notices()).with(feedback());

await ops.start();         // never blocks longer than 1.5 s, never throws on network errors
ops.updates.get();         // { outcome: 'none' | 'notice' | 'recommended' | 'required' | 'block', … }
```

## Update reminders by push

Send the device's push token with its type, so the dashboard can remind outdated installs to
update (spec §13). A tap on the reminder carries the store link:

```ts
import { openUpdateFromNotification, updateFromNotification } from '@iauti/platform';

await ops.identify({ pushToken, pushTokenType: 'fcm' }); // 'apns' | 'fcm' | 'expo'; inferred when left out

updateFromNotification(payload);                          // { target?, storeUrl? } or null
await openUpdateFromNotification(payload, (url) => window.open(url), myStorePage);
```

## Docs

- [Concepts](https://github.com/iauti/platform/blob/main/docs/concepts.md): manifest, modules, plugins, outcomes, privacy
- [Host the manifest](https://github.com/iauti/platform/blob/main/docs/hosting.md) · [Built-in plugins](https://github.com/iauti/platform/blob/main/docs/plugins/builtin.md) ·
  [Write a plugin](https://github.com/iauti/platform/blob/main/docs/plugins/writing-plugins.md) · [Spec](https://github.com/iauti/platform/blob/main/spec/README.md)

MIT licensed.
