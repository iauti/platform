# Platform Harness

An Expo app (SDK 58, React Native 0.88, dev client / CNG) that plays every UI surface and
condition of [`@iauti/platform-react-native`](../../sdks/react-native) offline: update outcomes,
targeting, notices, review moments, feedback (offline queue, 429 retry, 413/415 drop), reply
threads, dismissal memory, locale fallback, dark mode and large text.

The scenarios never touch the network (the Live screen does, see below). Each scenario case fixes the manifest, the device facts, the clock
and what an earlier launch left in storage. The manifest comes from an in-memory config source,
and feedback goes to a fake transport with a switchable mode (`ok`, `offline`, `429`, `413`,
`415`). Cases come from [`spec/conformance`](../../spec/conformance), which is the source of
truth, plus a few hand-written harness cases (markdown messages, threads, dismissal memory,
fresh text, locales).

Every screen shows the expected result next to the actual one (`exp-<key>` / `act-<key>`) and an
overall `verdict` (PASS / FAIL / WAITING). Every control has a stable testID.

## Test

```sh
pnpm --filter @iauti/platform-harness test        # each case: expectation = pure evaluator = runtime
pnpm --filter @iauti/platform-harness typecheck
```

## Run

```sh
pnpm --filter @iauti/platform-harness build:ios   # Release simulator build → build/PlatformHarness.app
xcrun simctl install <udid> apps/harness/build/PlatformHarness.app
```

`scripts/build-ios.mjs` runs prebuild, `pod install` and `xcodebuild`. It keeps DerivedData under
`build/` and stops if free disk drops below `HARNESS_MIN_FREE_GB` (default 2). Flags:

- `--no-prebuild` reuses `ios/`.
- `--clean` removes `ios/`, Pods and DerivedData, and keeps the `.app`.
- `--clean-all` also removes the `.app`.

You can open a scenario directly, without the list:

- Launch arguments, which skip iOS's "Open in…" prompt:
  `-harnessScenario <id> -harnessCase <n> [-harnessTheme dark] [-harnessLocale de]`
- A deep link: `iauti-harness://scenario/<id>?case=<n>`

For development: `pnpm --filter @iauti/platform-harness prebuild && … ios`. A dev client is
needed because of `react-native-view-shot`; Expo Go is not enough.

The mobile e2e suite in [`e2e/mobile`](../../e2e/mobile) drives this build on an iOS simulator or a real iPhone (`build:ios --device`)
(`pnpm --filter @iauti/platform-e2e test:mobile`).

## Live

"Live: IAUTI Platform Cloud" on the list (or `-harnessLive 1`, `iauti-harness://live`) opens a
screen that uses the network: the same SDK an app ships, with `@iauti/platform-cloud` and the
"Platform Harness" project's public key (`src/live.ts`; `EXPO_PUBLIC_HARNESS_KEY` or
`-harnessLiveKey ipk_…` point it elsewhere). It shows the update outcome and notices the
dashboard published, sends feedback with a screenshot and shows team replies. The live e2e suite
(`e2e/mobile-live`) drives it.

## Layout

- `src/scenarios/`: the catalogue (`catalogue.ts`), conformance loading, and the pure expectation
  (`expected.ts`).
- `src/fakes.ts`: the in-memory manifest, transport, threads and store review.
- `src/client.ts`: a session (storage, clock, fakes) plus `buildClient`. "Restart app" rebuilds
  the client on the same session.
- `src/ui/`: the list, the scenario screen, and one panel per surface.
