# React Native and Expo

`@iauti/platform-react-native` is the TypeScript core plus a platform plugin and React hooks. It has no
native code of its own: every device capability comes from an Expo module **if the app has it**,
so it runs in Expo Go, dev clients and bare apps.

| Capability | Uses, when installed | Without it |
|---|---|---|
| App version, build, bundle id | `expo-application`, else `expo-constants` (`expoConfig.version`, `ios.buildNumber` / `android.versionCode`, bundle id / package) | `info` option, else `0.0.0` |
| Install source | `expo-application` (iOS release type + StoreKit environment, Android Play referrer) | `info.installSource` |
| Locale, region | `expo-localization` | `Intl` |
| Storage | `react-native-mmkv` (3 or 4) | memory, with a dev warning — pass `storage` |
| Screenshot | `react-native-view-shot` | `captureScreen()` returns `null` |
| Shake | `expo-sensors` | no shake |
| System screenshot (screenshot trigger) | `expo-screen-capture` | the trigger never fires |
| Review prompt | `expo-store-review` (`storeReview()` plugin) | `moment()` → `unavailable` |

Every optional module is looked up with a `require` written directly in a `try` block, which
Metro (Expo and React Native defaults, `allowOptionalDependencies`) treats as optional: a module
the app has not installed does not fail the bundle, the feature is just off. No resolver
workaround is needed. To skip the lookup, pass the modules in:

```ts
import * as Application from 'expo-application';
import Constants from 'expo-constants';

reactNativePlatform({
  storage,
  modules: { application: Application, constants: Constants, viewShot: null, sensors: null },
});
```

A module passed in is used as is, `null` turns that feature off, a key left out is looked up.
`storeReview(StoreReview)` takes `expo-store-review` the same way.

`expo-application` is optional. Without it the version comes from `expo-constants`, which reads
the app config baked into the build: keep `version` and `ios.buildNumber` / `android.versionCode`
in app.config (with EAS remote versioning those are not in the config, so the build number is
missing; install `expo-application` or pass it). `info` overrides everything:

```ts
reactNativePlatform({ storage, info: { version: '1.4.2', build: 41 } });
```

### Install source

`installSource` (rules can target it, the dashboard counts by it) comes from `expo-application`,
with no native code of its own:

| Build | `installSource` |
|---|---|
| `__DEV__` (Metro) | `dev` |
| iOS simulator / development-signed | `dev` |
| iOS ad hoc / enterprise | `sideload` |
| iOS App Store–signed, StoreKit `sandbox` (TestFlight, App Review) | `testflight` |
| iOS App Store–signed, StoreKit `production` | `appstore` |
| iOS App Store–signed, environment unknown (expo-application before `getAppleStoreEnvironmentAsync`, or StoreKit offline on first launch) | `unknown` |
| Android, Play install referrer says `google-play` | `play` |
| Android otherwise | not set |

The lookup gives up after a second. Android cannot tell a sideload from other stores through the
referrer; for the exact answer pass the installer package yourself:

```ts
import DeviceInfo from 'react-native-device-info';
reactNativePlatform({
  storage,
  info: { installSource: installSourceFromInstaller(DeviceInfo.getInstallerPackageNameSync()) },
}); // com.android.vending → play, none / package installer → sideload, other stores → unknown
```

## Install

```bash
npx expo install @iauti/platform-react-native expo-localization expo-store-review react-native-mmkv
# optional: expo-application react-native-view-shot expo-sensors
```

## Set up

```ts
// src/platform.ts
import { createMMKV } from 'react-native-mmkv';
import {
  createPlatform, reactNativePlatform, mmkvStorage, staticConfig, mailSink, storeReview,
  updates, notices, feedback, review,
} from '@iauti/platform-react-native';

export const ops = createPlatform({ app: 'suitcase' })
  .use(reactNativePlatform({ storage: mmkvStorage(createMMKV({ id: 'iauti-platform' })) }))
  .use(staticConfig({ url: 'https://example.com/platform/{app}.json' }))
  .use(mailSink({ to: 'support@example.com' }))
  .use(storeReview())
  .with(updates())
  .with(notices())
  .with(feedback())
  .with(review());
```

```tsx
// app/_layout.tsx
import { PlatformProvider, startPlatform } from '@iauti/platform-react-native';
import { ops } from '@/platform';

// Starts once (a fast refresh starts nothing twice). Back in the foreground it fetches the
// manifest (`refreshOnForeground: false` if your own update gate does), sends queued reports and
// fetches new team replies. `push` keeps the dashboard's push token in step (see below).
startPlatform(ops, { push: oneSignalToken });

export default function Layout() {
  return (
    <PlatformProvider ops={ops}>
      <UpdateGate>
        <Stack />
      </UpdateGate>
    </PlatformProvider>
  );
}
```

Don't `await ops.start()` before the first render: the update state starts as `none` and changes
when the manifest arrives (at most 1.5 s), and the cached manifest is used immediately on later
launches.

## Updates

```tsx
import { useUpdate } from '@iauti/platform-react-native';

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
`dismissed`, `settled`, `promptKey`, the localized `text` and `openStore()` / `dismiss()`.

- `visible` is true at once for `required` / `block` (from the cached manifest too), and for
  anything else only once `settled`: this launch's manifest load finished, so the text is the
  freshest one. A manifest published later reaches the app on `refresh()`.
- For a one-time prompt (an alert), show it once per `promptKey`, not per target: the key changes
  when the rule, the target or the text changes (spec §6.1), so new text for the same version
  prompts again and the same text never does.
- `dismiss()` ("Later") hides that prompt; the last 20 dismissals are kept, so dismissing one
  update never brings back another.

```tsx
const shown = useRef<string | null>(null);
useEffect(() => {
  if (update.outcome !== 'recommended' || !update.visible || !update.promptKey) return;
  if (shown.current === update.promptKey) return;
  shown.current = update.promptKey;
  Alert.alert(update.text?.title ?? 'Update available', update.text?.body, [
    { text: 'Later', style: 'cancel', onPress: () => void update.dismiss() },
    { text: update.text?.action ?? 'Update', onPress: () => void update.openStore() },
  ]);
}, [update]);
```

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
import { usePlatform, useFeedbackConfig, useShakeToReport } from '@iauti/platform-react-native';

function FeedbackScreen() {
  const ops = usePlatform<typeof import('@/platform').ops>();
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

### After an error

Set `feedback.onError` in the manifest (the dashboard's "Ask after an error"), then report errors
and open the form from one place:

```tsx
import { PlatformErrorBoundary, useFeedbackTrigger } from '@iauti/platform-react-native';

function FeedbackTrigger() {
  const ops = usePlatform<typeof import('@/platform').ops>();
  useFeedbackTrigger((prompt) => {
    if (prompt.trigger === 'shake') return openFeedbackForm();
    // 'error': ask first; the report sent next carries the error's type and Sentry event id.
    Alert.alert('Something went wrong', 'Tell us what happened?', [
      { text: 'Not now', style: 'cancel', onPress: () => ops.feedback.dismissPrompt() },
      { text: 'Tell us', onPress: () => openFeedbackForm() },
    ]);
  });
  return null;
}

<PlatformErrorBoundary fallback={({ reset }) => <CrashScreen onRetry={reset} />}>
  <App />
</PlatformErrorBoundary>;

try { await sync(); } catch (e) { ops.feedback.reportError(e, { source: 'sync' }); }
```

- `ops.feedback.reportError(error, { eventId?, source? })` raises a prompt only when the manifest
  sets `onError`, the client has started, and no error prompt was raised in the last 5 minutes
  (`feedback({ errorCooldownMs })`). It returns whether it did.
- Only `error.name` (`TypeError`) is kept, never the message or stack. A report sent while the
  prompt is up gets `trigger: error`, `error.name`, `error.source` and `sentry.event` in its
  context, shown in the preview. `ops.feedback.dismissPrompt()` forgets the prompt; a sent report
  clears it.
- `useFeedbackTrigger` also opens on shakes (`feedback.shake`): use it **instead of**
  `useShakeToReport`. `useFeedbackPrompt()` returns the current prompt for your own UI.
- `PlatformErrorBoundary` calls `reportError` for render errors; its `onError(error, info)` may
  return `{ eventId }` (e.g. from `Sentry.captureException`). With Sentry, `sentry(Sentry, {
  promptOnError: errors })` reports errors Sentry sends instead: `errors = sentryErrors()` and
  `Sentry.init({ beforeSend: errors.beforeSend(yourBeforeSend) })`, so dropped or sampled-out
  events never prompt or link. Only **unhandled** errors (`mechanism.handled: false`: a render
  crash, an unhandled rejection) prompt; a caught request failure or a logged `console.error` is
  linked to the next report but never asks the user about something they did not see
  (`sentryErrors({ prompt: 'all' })` to prompt for every error). `promptOnError: true` needs no
  `beforeSend` but also sees events it drops; use it only without a `beforeSend` filter. See
  [Sentry](plugins/sentry.md).

### Triggers, the screenshot and the user's switch

`feedback.triggers` (see [Concepts](concepts.md#feedback-and-privacy)) decides per trigger
whether the app asks first or opens the form, and whether the screen is attached. The prompt
carries it all, so your own form can do what the native ones do:

```tsx
import { useFeedbackSwitches, useFeedbackTrigger } from '@iauti/platform-react-native';

useFeedbackTrigger((prompt) => {
  // prompt.action: 'ask' | 'form'; prompt.kind?: the kind to start on
  // prompt.screenshot?: Attachment, captured when it fired (screenshot mode 'attach')
  // prompt.screenshotMode: 'attach' | 'offer' | 'off'
  if (prompt.action === 'form') return openFeedbackForm(prompt);
  askFirst(() => openFeedbackForm(prompt));
});

function TriggerSwitches() {
  const { switches, set } = useFeedbackSwitches(); // [{ trigger, on }], only userCanDisable ones
  return switches.map((s) => (
    <Switch key={s.trigger} value={s.on} onValueChange={(on) => set(s.trigger, on)} />
  ));
}
```

- Show `prompt.screenshot` as a thumbnail with a remove button; send it with
  `submit({ message, attachments: [prompt.screenshot] })` only if it is still there. With mode
  `offer`, offer `captureScreen()` in the form.
- Outside React: `ops.feedback.switches$` (a store of `{ trigger, on }`),
  `ops.feedback.triggerEnabled(trigger)`, `await ops.feedback.setTriggerEnabled(trigger, on)`
  (persisted) and `await ops.feedback.trigger('shake' | 'screenshot')` to fire one yourself.
- The screenshot trigger listens with `expo-screen-capture` (`addScreenshotListener`) while the
  prompt is watched. On Android 14+ that needs the `DETECT_SCREEN_CAPTURE` permission in the app.
- Hooks (`onFeedbackPrompt`) get `action` and `screenshot: true`, never the image.

- Replies need a sink that returns a thread token and a `ThreadSource` (the Supabase plugin has
  both): `useThreads()`, `ops.feedback.messages(token)`, `ops.feedback.reply(token, text)`.

### Headless hooks: your own screens, the SDK's rules

To draw feedback and notices in your own components and words, use the headless hooks. They hold
the state and every rule (which screenshot a trigger brings, the starting kind, unread replies,
who may dismiss a notice); they render nothing and carry no copy.

```tsx
import {
  useFeedbackEntry, useFeedbackForm, useFeedbackPrompts, useFeedbackThread, useNoticeOverlays,
} from '@iauti/platform-react-native';

// Near the root: answers shakes, screenshots and errors. `ask` is your question, in your words.
useFeedbackPrompts({
  isFormOpen: () => pathname === '/feedback',
  openForm: () => router.push('/feedback'),
  ask: (prompt) => new Promise((yes) =>
    Alert.alert(t(`prompt.${prompt.trigger}`), undefined, [
      { text: t('later'), onPress: () => yes(false) }, { text: t('report'), onPress: () => yes(true) },
    ])),
});

const { available, unread } = useFeedbackEntry(); // settings row + badge; works without a provider
const form = useFeedbackForm();   // draft, kind, screenshot (attached or offered), send, result
const thread = useFeedbackThread(threads[0]); // messages oldest first, reply box, marked read
const { banners, sheet } = useNoticeOverlays(); // text, open(), dismiss() only when allowed
```

`form.result` is the `submit` result (`sent`, `queued`, `invalid` with its `error`, `failed`):
map it to your own line under the form.

Without a backend, `mailSink` opens the user's mail app with the report as text. Nothing leaves
the device until they tap Send there.

## Review moments

```ts
await ops.review.moment('export_done');   // { shown, reason, decided }
```

`decided` is false when the manifest has no review section or no such moment, or the store
prompt is unavailable: then your own "Enjoying the app?" prompt may ask. When true, the manifest
showed the prompt or held it back on purpose (its caps, cooldown, a pending update), so don't.

## Facts

```ts
ops.setFacts({ plan: entitlements.plan, documents: library.count });
```

## Testing

Use `memoryPlatform()`, `bundledConfig(manifest)` and `memorySink()` from `@iauti/platform` to run
the whole client in Jest or Vitest without a device.
