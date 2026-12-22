# React Native and Expo

`@appops/react-native` is the TypeScript core plus a platform plugin and React hooks. It has no
native code of its own: every device capability comes from an Expo module **if the app has it**,
so it runs in Expo Go, dev clients and bare apps.

| Capability | Uses, when installed | Without it |
|---|---|---|
| App version, build, bundle id | `expo-application`, else `expo-constants` (`expoConfig`) | `info` option |
| Locale, region | `expo-localization` | `Intl` |
| Storage | `react-native-mmkv` (3 or 4) | memory, with a dev warning — pass `storage` |
| Screenshot | `react-native-view-shot` | `captureScreen()` returns `null` |
| Shake | `expo-sensors` | no shake |
| Review prompt | `expo-store-review` (`storeReview()` plugin) | `moment()` → `unavailable` |

## Install

```bash
npx expo install @appops/react-native expo-localization expo-store-review react-native-mmkv
# optional: expo-application react-native-view-shot expo-sensors
```

## Set up

```ts
// src/appops.ts
import { createMMKV } from 'react-native-mmkv';
import {
  createAppOps, reactNativePlatform, mmkvStorage, staticConfig, mailSink, storeReview,
  updates, notices, feedback, review,
} from '@appops/react-native';

export const ops = createAppOps({ app: 'suitcase' })
  .use(reactNativePlatform({ storage: mmkvStorage(createMMKV({ id: 'appops' })) }))
  .use(staticConfig({ url: 'https://example.com/appops/{app}.json' }))
  .use(mailSink({ to: 'support@example.com' }))
  .use(storeReview())
  .with(updates())
  .with(notices())
  .with(feedback())
  .with(review());
```

```tsx
// app/_layout.tsx
import { AppState } from 'react-native';
import { AppOpsProvider } from '@appops/react-native';
import { ops } from '@/appops';

void ops.start();
AppState.addEventListener('change', (s) => {
  if (s === 'active') { void ops.refresh(); void ops.feedback.flush(); }
});

export default function Layout() {
  return (
    <AppOpsProvider ops={ops}>
      <UpdateGate>
        <Stack />
      </UpdateGate>
    </AppOpsProvider>
  );
}
```

Don't `await ops.start()` before the first render: the update state starts as `none` and changes
when the manifest arrives (at most 1.5 s), and the cached manifest is used immediately on later
launches.

## Updates

```tsx
import { useUpdate } from '@appops/react-native';

function UpdateGate({ children }: { children: React.ReactNode }) {
  const update = useUpdate();
  if (update.blocking)                          // required or block
    return <FullScreen title={update.text?.title ?? 'Update required'}
                       action="Update" onPress={update.openStore} />;
  return (
    <>
      {children}
      {update.visible && update.outcome === 'recommended' ? (
        <Banner title={update.text?.title ?? 'Update available'}
                onPress={update.openStore} onDismiss={update.dismiss} />
      ) : null}
    </>
  );
}
```

`useUpdate()` gives `outcome`, `reason`, `ruleId`, `target`, `storeUrl`, `blocking`, `visible`,
`dismissed`, the localized `text` and `openStore()` / `dismiss()`.

Add `itunesLookup()` so iOS users are never sent to a version the App Store does not serve yet:

```ts
.use(itunesLookup())   // needs the bundle id (expo-application or expoConfig.ios.bundleIdentifier)
```

## Notices

```tsx
const { notices, dismiss, text } = useNotices();
return notices.map((n) => <Banner key={n.id} {...text(n)} onDismiss={n.dismissible === false ? undefined : () => dismiss(n.id)} />);
```

## Feedback

```tsx
import { useAppOps, useFeedbackConfig, useShakeToReport } from '@appops/react-native';

function FeedbackScreen() {
  const ops = useAppOps<typeof import('@/appops').ops>();
  const config = useFeedbackConfig();
  const [message, setMessage] = useState('');
  const [preview, setPreview] = useState<FeedbackReport | null>(null);

  const send = async () => {
    const result = await ops.feedback.submit({ message, kind: 'bug' });
    if (result.status === 'invalid') return showError(result.error); // empty, too_long, invalid_email…
    // 'sent', 'queued' (offline: it goes out later) or 'failed'
  };
  // Show `await ops.feedback.preview({ message })` before sending: it is exactly what is sent.
}
```

- `ops.feedback.setContext({ screen: 'export' })` adds context to every report; it is visible in
  the preview.
- `ops.feedback.captureScreen()` takes the screenshot. Take it **before** you show your form, so
  the form is not in it.
- `useShakeToReport(open)` calls `open` on a shake when the manifest sets `feedback.shake`.
- Replies need a sink that returns a thread token and a `ThreadSource` (the Supabase plugin has
  both): `useThreads()`, `ops.feedback.messages(token)`, `ops.feedback.reply(token, text)`.

Without a backend, `mailSink` opens the user's mail app with the report as text. Nothing leaves
the device until they tap Send there.

## Review moments

```ts
await ops.review.moment('export_done');   // { shown, reason }
```

## Facts

```ts
ops.setFacts({ plan: entitlements.plan, documents: library.count });
```

## Testing

Use `memoryPlatform()`, `bundledConfig(manifest)` and `memorySink()` from `@appops/core` to run
the whole client in Jest or Vitest without a device.
