/**
 * Facts for the public landing page that are not copy: prices, links and the setup snippet.
 * The copy lives in messages/<locale>.json (`Landing`), plan limits in @iauti/platform-billing.
 * Prices match the live Stripe prices and the terms (checked by test/landing.test.ts).
 */
export const REPO_URL = 'https://github.com/iauti/platform';
export const DOCS_URL = `${REPO_URL}#docs`;
/** The 10-minute guide for teams that only want update rules. */
export const QUICKSTART_URL = `${REPO_URL}/blob/main/docs/quickstart-updates.md`;
/** Using the SDK with an existing Firebase Remote Config setup. */
export const FIREBASE_GUIDE_URL = `${REPO_URL}/blob/main/docs/keep-firebase.md`;

/** Euro amounts per paid plan, VAT included where it applies (terms §3). */
export const PRICES = {
  indie: { month: 8, year: 80 },
  pro: { month: 19, year: 190 },
  studio: { month: 49, year: 490 },
} as const;

/**
 * Founding price lock (terms §3): a subscription to Indie or Studio started by this day keeps its
 * price for as long as it runs without a break.
 */
export const FOUNDING_LOCK_UNTIL = '2027-03-31';

/** start() waits at most this long for the manifest (docs/concepts.md). */
export const START_TIMEOUT_SECONDS = 1.5;

/** Every plan deletes data older than this (privacy §4, the retention job). */
export const RETENTION_MONTHS = 13;

/**
 * The hero's setup code, one tab per SDK. Shorter than the dashboard's copy-paste snippets
 * (lib/snippets.ts) but the same calls; test/landing.test.ts keeps the two in step.
 */
export const HERO_SNIPPETS = [
  {
    id: 'react-native',
    label: 'React Native',
    code: `import { createPlatform, updates, notices,
         feedback, review } from '@iauti/platform'
import { reactNativePlatform, storeReview }
         from '@iauti/platform-react-native'
import { platformCloud } from '@iauti/platform-cloud'

export const ops = createPlatform({ app: 'my-app' })
  // state in react-native-mmkv
  // (Expo Go: AsyncStorage)
  .use(reactNativePlatform())
  .use(platformCloud({ key: 'ipk_…' }))
  .use(storeReview())
  .with(updates())
  .with(notices())
  .with(feedback())
  .with(review())

await ops.start()  // at most 1.5 s, then cache
ops.updates.get()  // { outcome: 'required', … }`,
  },
  {
    id: 'swift',
    label: 'Swift',
    code: `import IautiPlatform
import IautiPlatformCloud
import IautiPlatformUI
import SwiftUI

@main struct MyApp: App {
  @StateObject var ops = IautiPlatform(app: "my-app")
    .use(PlatformCloud(key: "ipk_…"))
    .use(ITunesLookup())

  var body: some Scene {
    WindowGroup {
      ContentView()
        .platformUpdatePrompt(ops)
        // at most 1.5 s, then cache
        .task { await ops.start() }
    }
  }
}
// ops.updates.current.outcome  // .required, …`,
  },
  {
    id: 'kotlin',
    label: 'Kotlin',
    code: `class App : Application() {
  lateinit var platform: IautiPlatform

  override fun onCreate() {
    super.onCreate()
    val storage = SharedPreferencesStorage(this)
    platform = IautiPlatform
      .builder(app = "my-app", info = AndroidPlatform.info(this))
      .use(storage)
      .use(PlatformCloud(key = "ipk_…", storage = storage))
      .build()
    ProcessLifecycleOwner.get().lifecycleScope.launch {
      platform.start()  // at most 1.5 s, then cache
    }
  }
}
// platform.updates.state.value.outcome  // Outcome.REQUIRED, …`,
  },
] as const;
