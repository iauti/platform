/** Copy-paste setup code for a project, per SDK. Pure, so the wizard, the rules page and tests share it. */
import sdkPackage from '@iauti/platform/package.json';

/**
 * The SDK release the install lines pin. The Swift package, the podspec and the Android artifacts
 * carry the npm version of @iauti/platform (scripts/sync-native-version.mjs), so one number fits all.
 */
export const SDK_VERSION: string = sdkPackage.version;

export interface SnippetInput {
  slug: string;
  publicKey: string;
  /** The platform API base, `https://<ref>.supabase.co/functions/v1/platform-api`. */
  apiHost: string;
  iosBundleId?: string;
}

export interface Snippet {
  id: 'react-native' | 'swift' | 'kotlin';
  label: string;
  install: string;
  code: string;
}

/** IAUTI Platform Cloud's API on its custom domain: the SDKs' default (`PLATFORM_CLOUD_HOST`). */
export const DEFAULT_API_HOST = 'https://api.iautilabs.com/functions/v1/platform-api';

/** IAUTI Platform Cloud's own Supabase project, whose API the custom domain serves. */
const CLOUD_SUPABASE_URL = 'https://vrikczqbetcgztgczzlt.supabase.co';

/**
 * The hosted API base for a Supabase project URL; the cloud default when it is not set or is the
 * cloud's own project (so the snippets leave `host` out and apps follow the SDK default).
 */
export function apiHostFor(supabaseUrl: string | undefined): string {
  const base = (supabaseUrl ?? '').trim().replace(/\/+$/, '');
  if (base.toLowerCase() === CLOUD_SUPABASE_URL) return DEFAULT_API_HOST;
  return /^https?:\/\//.test(base) ? `${base}/functions/v1/platform-api` : DEFAULT_API_HOST;
}

/** The SDK tab to open first: Swift for an iOS-only app, Kotlin for Android-only, else React Native. */
export function initialSdk(platforms: Iterable<string>): Snippet['id'] {
  const set = new Set(platforms);
  const ios = set.has('ios');
  const android = set.has('android');
  return ios && !android ? 'swift' : android && !ios ? 'kotlin' : 'react-native';
}

const swiftString = (s: string) => s.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
const kotlinString = (s: string) => swiftString(s).replace(/\$/g, '\\$');

export function setupSnippets({ slug, publicKey, apiHost, iosBundleId }: SnippetInput): Snippet[] {
  const host = apiHost.replace(/\/+$/, '');
  const custom = host !== DEFAULT_API_HOST;
  const typeName = slug.replace(/(^|-)([a-z0-9])/g, (_, __, c: string) => c.toUpperCase()).replace(/^\d/, 'App$&');

  return [
    {
      id: 'react-native',
      label: 'React Native',
      install: 'npm install @iauti/platform @iauti/platform-react-native @iauti/platform-cloud react-native-mmkv',
      code: `import { createPlatform, updates, notices, feedback, review } from '@iauti/platform'
import { reactNativePlatform, storeReview } from '@iauti/platform-react-native'
import { platformCloud } from '@iauti/platform-cloud'

// State (cached manifest, install id) lives in react-native-mmkv. Expo Go has no MMKV:
// there it uses @react-native-async-storage/async-storage (npx expo install it).
export const ops = createPlatform({ app: '${slug}' })
  .use(reactNativePlatform())
  .use(platformCloud({ key: '${publicKey}'${custom ? `, host: '${host}'` : ''} }))
  .use(storeReview())
  .with(updates()).with(notices()).with(feedback()).with(review())

// at startup
await ops.start()

// In your root component: <PlatformProvider ops={ops}><UpdatePrompt />…</PlatformProvider>`,
    },
    {
      id: 'swift',
      label: 'Swift',
      install:
        `.package(url: "https://github.com/iauti/platform", from: "${SDK_VERSION}")  // products: IautiPlatform, IautiPlatformCloud, IautiPlatformReview, IautiPlatformUI`,
      code: `import IautiPlatform
import IautiPlatformCloud
import IautiPlatformReview
import IautiPlatformUI
import SwiftUI

@main
struct ${typeName}App: App {
  @StateObject private var ops = IautiPlatform(app: "${swiftString(slug)}")
    .use(PlatformCloud(key: "${swiftString(publicKey)}"${custom ? `, host: URL(string: "${swiftString(host)}")!` : ''}))
    .use(ITunesLookup(${iosBundleId ? `bundleId: "${swiftString(iosBundleId)}"` : ''}))
    .use(StoreKitReview())
  @Environment(\\.scenePhase) private var scenePhase

  var body: some Scene {
    WindowGroup {
      ContentView()
        .environmentObject(ops)
        .platformUpdatePrompt(ops)
        .task { await ops.start() }
        // Back in the foreground: fresh manifest and a check-in.
        .onChange(of: scenePhase) { phase in
          if phase == .active { Task { await ops.refresh() } }
        }
    }
  }
}

// After sign-in, or when the push token arrives:
// await ops.identify(userId: user.id, pushToken: token)`,
    },
    {
      id: 'kotlin',
      label: 'Kotlin',
      install: [
        ...['core', 'cloud', 'android', 'ui'].map((a) => `implementation("com.iautilabs.platform:${a}:${SDK_VERSION}")`),
        'implementation("androidx.lifecycle:lifecycle-process:2.8.7")  // ProcessLifecycleOwner, lifecycleScope',
      ].join('\n'),
      code: `import android.app.Application
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.ProcessLifecycleOwner
import androidx.lifecycle.lifecycleScope
import com.iautilabs.platform.IautiPlatform
import com.iautilabs.platform.android.AndroidPlatform
import com.iautilabs.platform.android.SharedPreferencesStorage
import com.iautilabs.platform.cloud.PlatformCloud
import kotlinx.coroutines.launch

class App : Application() {
    lateinit var platform: IautiPlatform

    override fun onCreate() {
        super.onCreate()
        val storage = SharedPreferencesStorage(this)
        platform = IautiPlatform.builder(app = "${kotlinString(slug)}", info = AndroidPlatform.info(this))
            .use(storage)
            .use(PlatformCloud(key = "${kotlinString(publicKey)}"${custom ? `, host = "${kotlinString(host)}"` : ''}, storage = storage))
            .build()

        // On launch and on every return to the foreground: fresh manifest and a check-in.
        ProcessLifecycleOwner.get().lifecycle.addObserver(object : DefaultLifecycleObserver {
            override fun onStart(owner: LifecycleOwner) {
                owner.lifecycleScope.launch { platform.start() }
            }
        })
    }
}

// In your root composable (com.iautilabs.platform.ui): PlatformUpdatePrompt(platform)
// After sign-in, or when the FCM token arrives (in a coroutine):
// platform.identify(userId = user.id, pushToken = token)`,
    },
  ];
}
