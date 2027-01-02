# Only update rules, in 10 minutes

The smallest setup: one JSON file you host yourself, one module (`updates()`), and the ready-made
update screen. No account, no feedback, no reviews. Add those later with one line each.

## 1. Put the manifest online (2 min)

Save this as `myapp.json` anywhere that serves HTTPS: your website's `public/` folder, a GitHub
repo (use the raw URL), S3, R2. [hosting.md](hosting.md) lists the options.

```json
{
  "schemaVersion": 1,
  "app": "myapp",
  "manifestVersion": 1,
  "platforms": {
    "ios":     { "minimum": "1.0.0", "latest": "1.2.0", "storeUrl": "https://apps.apple.com/app/id1234567890" },
    "android": { "minimum": "1.0.0", "latest": "1.2.0", "storeUrl": "https://play.google.com/store/apps/details?id=com.example.myapp" }
  }
}
```

- Below `minimum`: the user must update (a full screen with only Update).
- Below `latest`: the user is asked once (a dialog with Update and Later).
- `storeUrl` is optional; without it the SDK opens the app's own store page.

## 2. Add the SDK (5 min)

### React Native / Expo

```bash
npx expo install @iauti/platform-react-native react-native-mmkv
# Expo Go: also npx expo install @react-native-async-storage/async-storage
```

```tsx
// app/_layout.tsx
import { createPlatform, reactNativePlatform, staticConfig, updates,
         PlatformProvider, startPlatform, UpdatePrompt } from '@iauti/platform-react-native';

const ops = createPlatform({ app: 'myapp' })
  .use(reactNativePlatform())
  .use(staticConfig({ url: 'https://example.com/myapp.json' }))
  .with(updates());

startPlatform(ops);

export default function Layout() {
  return (
    <PlatformProvider ops={ops}>
      <Stack />
      <UpdatePrompt />
    </PlatformProvider>
  );
}
```

### iOS (SwiftUI)

Add the package `https://github.com/iauti/platform` with the products `IautiPlatform` and
`IautiPlatformUI`.

```swift
import IautiPlatform
import IautiPlatformUI
import SwiftUI

@main
struct MyApp: App {
  @StateObject private var ops = IautiPlatform(app: "myapp")
    .use(StaticConfig(url: URL(string: "https://example.com/myapp.json")!))
  @Environment(\.scenePhase) private var scenePhase

  var body: some Scene {
    WindowGroup {
      ContentView()
        .platformUpdatePrompt(ops)
        .task { await ops.start() }
        .onChange(of: scenePhase) { phase in
          if phase == .active { Task { await ops.refresh() } }
        }
    }
  }
}
```

### Android (Compose)

```kotlin
implementation("com.iautilabs.platform:core:0.8.0")
implementation("com.iautilabs.platform:android:0.8.0")
implementation("com.iautilabs.platform:ui:0.8.0")
```

```kotlin
class App : Application() {
    lateinit var ops: IautiPlatform

    override fun onCreate() {
        super.onCreate()
        ops = IautiPlatform.builder(app = "myapp", info = AndroidPlatform.info(this))
            .use(SharedPreferencesStorage(this))
            .use(StaticConfig("https://example.com/myapp.json"))
            .build()
        ProcessLifecycleOwner.get().lifecycle.addObserver(object : DefaultLifecycleObserver {
            override fun onStart(owner: LifecycleOwner) {
                owner.lifecycleScope.launch { ops.start() }
            }
        })
    }
}

// In your activity
setContent {
    AppTheme {
        AppContent()
        PlatformUpdatePrompt((application as App).ops)
    }
}
```

## 3. Try it (3 min)

Set `minimum` above the version you are running, publish the file, and reopen the app: it shows
"Update required". Set it back and reopen: the screen is gone.

The SDK waits at most 1.5 s for the file at start, caches it on the device, and never blocks your
app on a network error. With no file at all, nothing is shown.

## Next

- **Kill switch** for one broken build: a rule with `"outcome": "block"`
  ([hosting.md](hosting.md#rollout-and-rollback)).
- **Rollouts, regions, OS versions, TestFlight only**: rules, see [concepts.md](concepts.md#rules-and-facts).
- **Already on Firebase Remote Config?** Keep it: [keep-firebase.md](keep-firebase.md).
- **A dashboard instead of a JSON file**, with a rule editor, a simulator and rollback:
  swap `staticConfig` for `platformCloud({ key })` ([cloud.md](cloud.md)).
- The full guides: [React Native](react-native.md) · [iOS](ios.md) · [Android](android.md).
