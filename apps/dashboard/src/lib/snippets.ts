/** Copy-paste setup code for a new project, per SDK. Pure, so the wizard and tests share it. */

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

export const DEFAULT_API_HOST = 'https://vrikczqbetcgztgczzlt.supabase.co/functions/v1/platform-api';

/** The hosted API base for a Supabase project URL; the cloud default when it is not set. */
export function apiHostFor(supabaseUrl: string | undefined): string {
  const base = (supabaseUrl ?? '').trim().replace(/\/+$/, '');
  return /^https?:\/\//.test(base) ? `${base}/functions/v1/platform-api` : DEFAULT_API_HOST;
}

const swiftString = (s: string) => s.replace(/\\/g, '\\\\').replace(/"/g, '\\"');

export function setupSnippets({ slug, publicKey, apiHost, iosBundleId }: SnippetInput): Snippet[] {
  const host = apiHost.replace(/\/+$/, '');
  const custom = host !== DEFAULT_API_HOST;
  const manifestUrl = `${host}/v1/manifest`;
  const typeName = slug.replace(/(^|-)([a-z0-9])/g, (_, __, c: string) => c.toUpperCase()).replace(/^\d/, 'App$&');

  return [
    {
      id: 'react-native',
      label: 'React Native',
      install: 'npm install @iauti/platform @iauti/platform-react-native @iauti/platform-cloud',
      code: `import { createPlatform, updates, notices, feedback, review } from '@iauti/platform'
import { reactNativePlatform, storeReview } from '@iauti/platform-react-native'
import { platformCloud } from '@iauti/platform-cloud'

export const ops = createPlatform({ app: '${slug}' })
  .use(reactNativePlatform())
  .use(platformCloud({ key: '${publicKey}'${custom ? `, host: '${host}'` : ''} }))
  .use(storeReview())
  .with(updates()).with(notices()).with(feedback()).with(review())

// at startup
await ops.start()`,
    },
    {
      id: 'swift',
      label: 'Swift',
      install: '.package(url: "https://github.com/iauti/platform", from: "0.1.0")  // products: IautiPlatform, IautiPlatformReview',
      code: `import IautiPlatform
import IautiPlatformReview
import SwiftUI

@main
struct ${typeName}App: App {
  @StateObject private var ops = IautiPlatform(app: "${swiftString(slug)}")
    .use(StaticConfig(url: URL(string: "${swiftString(`${manifestUrl}?key=${publicKey}`)}")!))
    .use(ITunesLookup(${iosBundleId ? `bundleId: "${swiftString(iosBundleId)}"` : ''}))
    .use(StoreKitReview())

  var body: some Scene {
    WindowGroup {
      ContentView()
        .environmentObject(ops)
        .task { await ops.start() }
    }
  }
}`,
    },
    {
      id: 'kotlin',
      label: 'Kotlin',
      install: 'implementation("com.iautilabs.platform:core:0.1.0")\nimplementation("com.iautilabs.platform:android:0.1.0")',
      code: `class App : Application() {
    lateinit var platform: IautiPlatform

    override fun onCreate() {
        super.onCreate()
        platform = IautiPlatform.builder(app = "${slug}", info = AndroidPlatform.info(this))
            .use(StaticConfig("${manifestUrl}", headers = mapOf("x-platform-key" to "${publicKey}")))
            .use(SharedPreferencesStorage(this))
            .build()

        ProcessLifecycleOwner.get().lifecycleScope.launch { platform.start() }
    }
}`,
    },
  ];
}
