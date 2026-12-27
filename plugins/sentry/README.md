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

To offer the feedback form after a crash, forward from your `beforeSend` the events you keep, so
dropped or sampled-out events never prompt or get linked:

```ts
import { sentry, sentryErrors } from '@iauti/platform-sentry';

const errors = sentryErrors();
Sentry.init({
  beforeSend: (event) => {
    const out = scrub(event);
    if (out) errors.forward(out);
    return out;
  },
});
ops.use(sentry(Sentry, { promptOnError: errors }));
```

`promptOnError: true` uses an event processor instead; it runs before `beforeSend`, so use it only
when Sentry sends every error it captures.

Docs: [Sentry plugin](https://github.com/iauti/platform/blob/main/docs/plugins/sentry.md) · [Repository](https://github.com/iauti/platform)

MIT licensed.
