# @iauti/platform-sentry

Sentry for the IAUTI Platform SDK: tag every event with the rule and manifest the device saw,
link feedback reports to crashes, optionally offer the feedback form after a captured error, and
mirror feedback to Sentry User Feedback. It has no
dependency on `@sentry/*`: you pass your own `Sentry` object, so it works with
`@sentry/react-native`, `@sentry/browser` and any version that has `setTag`.

## Install

```bash
npm install @iauti/platform-sentry
```

`@iauti/platform` is a peer dependency (`@iauti/platform-react-native` brings it).

## Quick start

```ts
import * as Sentry from '@sentry/react-native';
import { sentry } from '@iauti/platform-sentry';

ops.use(sentry(Sentry, { tagRules: true, linkEvents: true, mirrorFeedback: false, promptOnError: false }));
```

Docs: [Sentry plugin](https://github.com/iauti/platform/blob/main/docs/plugins/sentry.md) · [Repository](https://github.com/iauti/platform)

MIT licensed.
