# IAUTI Platform

Decide which app versions may run, tell users about it, hear back from them, and ask for a
review at the right moment. One SDK for React Native, iOS and Android, and **every backend
piece is a plugin**: IAUTI Platform cloud, your own Supabase or Firebase, Sentry, a static file, a webhook.

**[platform.iautilabs.com](https://platform.iautilabs.com/?utm_source=github&utm_medium=readme&utm_campaign=repo)**: the hosted dashboard, free for one app. Or keep everything in your own files and backend; the SDKs work without it.

```ts
import { createPlatform, reactNativePlatform, staticConfig, mailSink, storeReview,
         updates, notices, feedback, review } from '@iauti/platform-react-native';

export const ops = createPlatform({ app: 'suitcase' })
  .use(reactNativePlatform())
  .use(staticConfig({ url: 'https://example.com/platform/suitcase.json' }))
  .use(mailSink({ to: 'support@example.com' }))
  .use(storeReview())
  .with(updates()).with(notices()).with(feedback()).with(review());

await ops.start();               // waits at most 1.5 s for the manifest, never throws on network errors
ops.updates.get();               // { outcome: 'recommended', target: '0.3.0', visible: true, … }
await ops.review.moment('export_done');
```

| | |
|---|---|
| **Update rules** | minimum / latest per platform, ordered rules (version, build, OS, region, install source, rollout %, allowlist, time window, facts), kill switch, store check |
| **Notices** | banners and sheets targeted by the same rules |
| **Feedback** | report with preview of everything sent, screenshot, offline queue, reply threads |
| **Review moments** | the store review prompt, only after something the user did, with caps and cooldowns |
| **Ideas board** | list, vote, propose (with a BoardSource plugin) |

## Packages

| Package | What |
|---|---|
| [`@iauti/platform`](sdks/js-core) | Pure TypeScript: evaluation, runtime, plugin API, built-in plugins. No dependencies. |
| [`@iauti/platform-react-native`](sdks/react-native) | Platform plugin, store review, mail sink, React hooks. Works in Expo Go. |
| [`@iauti/platform-cloud`](plugins/cloud) | IAUTI Platform Cloud or your self-hosted server: manifest, feedback, replies, install check-ins |
| [`@iauti/platform-sentry`](plugins/sentry) | Tag Sentry events with rules, link reports to crashes, mirror feedback |
| [`@iauti/platform-supabase`](plugins/supabase) | Manifest, reports, threads, board and screenshots in your Supabase project |
| [`@iauti/platform-firebase`](plugins/firebase) | Remote Config manifest, Firestore reports, Storage screenshots |
| [Swift package](sdks/apple) | `IautiPlatform`, `IautiPlatformCloud`, `IautiPlatformReview`, `IautiPlatformSentry`, `IautiPlatformUI` — SPM (root `Package.swift`), CocoaPods `:git` |
| [Android](sdks/android) | `com.iautilabs.platform:core`, `:cloud`, `:android`, `:review`, `:update`, `:sentry`, `:ui` |

## Docs

- **Start here:** [Only update rules, in 10 minutes](docs/quickstart-updates.md) ·
  [Keep Firebase Remote Config](docs/keep-firebase.md)
- [Concepts](docs/concepts.md): manifest, modules, plugins, outcomes, privacy
- Integrate: [React Native / Expo](docs/react-native.md) · [iOS](docs/ios.md) · [Android](docs/android.md)
- [Host the manifest](docs/hosting.md) · [IAUTI Platform Cloud and `identify`](docs/cloud.md) ·
  [Self-host the server](docs/self-hosting.md) ([`server/`](server))
- Plugins: [write your own](docs/plugins/writing-plugins.md) · [ports reference](docs/plugins/ports.md) ·
  [built-in](docs/plugins/builtin.md) · [Sentry](docs/plugins/sentry.md) · [Supabase](docs/plugins/supabase.md) ·
  [Firebase](docs/plugins/firebase.md)
- [Server architecture](docs/architecture.md): billing, mail and notifications as ports, adapters and fakes
- [Spec](spec/README.md): the contract every SDK implements, with [conformance cases](spec/conformance)

## Develop

```bash
pnpm install
pnpm check            # typecheck + tests of every TypeScript package
swift test            # the Swift package, including the conformance cases
pnpm test:android     # the Kotlin modules
python3 scripts/gen-conformance.py   # regenerate spec/conformance after editing the cases
```

[`apps/harness`](apps/harness) is an Expo app that plays every React Native surface and condition
offline, one scenario per conformance case. The mobile e2e suite (`e2e/mobile`) drives it on an
iOS simulator.

Releases: [docs/releasing.md](docs/releasing.md) (npm via changesets and trusted publishing).

A behaviour change starts in `spec/`: change the document and the cases, then every SDK.

MIT licensed.
