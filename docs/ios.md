# IAUTI Platform for iOS, macOS and tvOS

The Swift SDK reads your IAUTI Platform manifest, decides what the app should do (ask for an update,
show a notice, offer feedback, ask for a review) and leaves the UI to you. It has no third-party
dependencies. It runs on iOS 15, macOS 12 and tvOS 15 or later, with Swift 6.

The rules it follows are in [spec/README.md](../spec/README.md). The Swift code passes every case
in `spec/conformance`.

## Install

### Swift Package Manager

In Xcode: **File → Add Package Dependencies…** and enter the repository URL:

```
https://github.com/iauti/platform
```

Or in `Package.swift`:

```swift
.package(url: "https://github.com/iauti/platform", from: "0.8.0"),
// …
.target(name: "MyApp", dependencies: [
  .product(name: "IautiPlatform", package: "platform"),
  .product(name: "IautiPlatformCloud", package: "platform"),   // IAUTI Platform Cloud: manifest, feedback, check-ins
  .product(name: "IautiPlatformReview", package: "platform"),  // StoreKit review prompt
  .product(name: "IautiPlatformSentry", package: "platform"),  // optional Sentry glue
  .product(name: "IautiPlatformUI", package: "platform"),      // optional ready-made SwiftUI prompts
]),
```

### CocoaPods

CocoaPods trunk is read-only, so IAUTI Platform is not published there. Install from git:

```ruby
pod 'IautiPlatform', :git => 'https://github.com/iauti/platform.git', :tag => 'v0.8.0'
pod 'IautiPlatform/Cloud', :git => 'https://github.com/iauti/platform.git', :tag => 'v0.8.0'
pod 'IautiPlatform/Review', :git => 'https://github.com/iauti/platform.git', :tag => 'v0.8.0'
pod 'IautiPlatform/Sentry', :git => 'https://github.com/iauti/platform.git', :tag => 'v0.8.0'
pod 'IautiPlatform/UI', :git => 'https://github.com/iauti/platform.git', :tag => 'v0.8.0'
```

With CocoaPods every subspec lands in one `IautiPlatform` module, so `import IautiPlatform` is enough.
With SPM, also `import IautiPlatformCloud`, `import IautiPlatformReview`, `import IautiPlatformSentry`
and `import IautiPlatformUI`.

## Ready-made UI (IautiPlatformUI)

Optional. Skip it if you draw your own prompts: `ops.updates` and `ops.notices` give you
everything, including `format` (spec §10) and `parseText` for formatted bodies.

```swift
import IautiPlatformUI

ContentView()
  .platformUpdatePrompt(ops)  // or strings: UpdatePromptStrings with your own text, image: Image("update")
  .platformNotices(ops)
```

- Plain text that can be dismissed uses the system alert.
- Formatted text (`format: "markdown"`) uses a sheet with native rendering: bold, italic, links and
  lists through `AttributedString`, no third-party code. `PlatformText(body, format:)` is the same
  view for your own screens.
- `required` and `block` cover the screen and cannot be dismissed. Notices that are not dismissible
  show as sheets that cannot be swiped away.
- `.platformFeedbackPrompt(ops)` asks "Something went wrong" after an error and "Report a problem?"
  after a shake, and opens the form on "Report" (see [Feedback after an error or a shake](#feedback-after-an-error-or-a-shake)).
  `FeedbackPromptStrings` holds its words.
- `.platformFeedback(ops, isPresented: $showFeedback)` takes a screenshot of the current screen and
  shows `PlatformFeedbackForm` in a sheet: kind, message, email as the manifest asks for it, an
  "Attach screenshot" switch and everything else that will be sent. `FeedbackFormStrings` holds
  its words. Use `PlatformFeedbackForm(ops:screenshot:onDone:)` directly to place it yourself, and
  `PlatformScreenshot.capture()` to take the screenshot before you present it.

### Languages

The UI ships its own text in **English, German, Romanian and Russian**, from a String Catalog
(`Localizable.xcstrings`) in the `IautiPlatformUI` resource bundle (`IautiPlatformUI.bundle` with
CocoaPods). It follows the language iOS picks for your app, so list the languages your app
supports (Xcode → Project → Info → Localizations); an app that only ships English shows English.
English is the fallback for any other language.

The string structs (`UpdatePromptStrings`, `FeedbackPromptStrings`, `FeedbackFormStrings`) start
from that text. Set a field to override it, or set them all to add a language from your own
catalog:

```swift
var update = UpdatePromptStrings()        // the SDK's text in the current language
update.later = String(localized: "Not now")  // your own text wins
ContentView()
  .platformUpdatePrompt(ops, strings: update)
  .platformNotices(ops, close: String(localized: "Close"))  // nil (the default) uses the SDK's
```

Text from the manifest (titles, bodies, buttons) is picked per locale by the platform and is not
part of the catalog.

## Quick start (SwiftUI)

```swift
import IautiPlatform
import IautiPlatformCloud
import IautiPlatformReview
import SwiftUI

@main
struct SuitcaseApp: App {
  @StateObject private var ops = IautiPlatform(app: "suitcase")
    .use(PlatformCloud(key: "ipk_…"))   // manifest, feedback and check-ins; the key is in the dashboard
    .use(ITunesLookup())
    .use(StoreKitReview())
  @Environment(\.scenePhase) private var scenePhase

  var body: some Scene {
    WindowGroup {
      RootView()
        .environmentObject(ops)
        .task { await ops.start() }
        .onChange(of: scenePhase) { phase in
          if phase == .active { Task { await ops.refresh() } }  // fresh manifest, check-in, queue
        }
    }
  }
}

struct RootView: View {
  @EnvironmentObject var ops: IautiPlatform
  @Environment(\.openURL) private var openURL

  var body: some View {
    let update = ops.state.update
    if update.outcome == .required || update.outcome == .block {
      // Blocking screen: the user cannot continue on this version.
      VStack(spacing: 16) {
        Text(ops.updates.text?.title ?? "Please update")
          .font(.title2)
        if let body = ops.updates.text?.body { Text(body) }
        if let url = ops.updates.storeURL {
          Button("Update") { openURL(url) }
        }
      }
      .padding()
    } else {
      VStack(spacing: 0) {
        if ops.updates.shouldShowBanner {
          // Recommended update: a banner the user can dismiss.
          HStack {
            Text(ops.updates.text?.title ?? "Update available")
            Spacer()
            if let url = ops.updates.storeURL { Button("Update") { openURL(url) } }
            Button("Later") { ops.updates.dismiss() }
          }
          .padding()
        }
        ForEach(ops.notices.active) { notice in
          HStack {
            Text(ops.notices.text(for: notice)?.title ?? "")
            Spacer()
            if notice.dismissible { Button("OK") { ops.notices.dismiss(notice.id) } }
          }
          .padding()
        }
        HomeView()
      }
    }
  }
}
```

Not on IAUTI Platform Cloud? Use `StaticConfig(url:)` for the manifest and `WebhookSink(url:)`
for feedback instead of `PlatformCloud`; everything else stays the same.

`ops.updates.storeURL` is the manifest's `storeUrl`. Without one, it is the page the last store
lookup reported: `itms-apps://apps.apple.com/app/id<id>` when the App Store id is known
(`https://apps.apple.com/app/id<id>` on macOS), else the lookup's `trackViewUrl`. With nothing
known yet, `await ops.updates.resolveStoreURL()` looks the app up by bundle id (with the
installed `ITunesLookup`, else an `ITunesLookup` for the install's region; at most 1.5 s).
`platformUpdatePrompt` does this when Update is tapped, so set `storeUrl` in the dashboard and
the prompt never needs a lookup.

`shouldShowBanner` waits for `start()` to finish, so a recommended prompt shows the freshest text
of this launch; required and block show at once from the cached manifest. "Later" hides that
prompt until its rule, target or text changes (spec §6.1): show a one-time alert once per
`ops.updates.promptKey`.

`start()` never throws. It loads the cached manifest, collects facts, fetches the config and
evaluates. The 1.5 s budget covers the config fetch only; the facts providers run alongside it
with 300 ms each. Then, only when an update is due and a store source (`ITunesLookup`) is
installed, it waits up to another 1.5 s for the store lookup. So `start()` takes about 1.5 s
at most without a store source and about 3 s at most with one, plus the local work (reading
storage, evaluating), which is not timed. The check-in after `start()` runs in the background;
`refresh()` does the same load and then also waits for its check-in (up to 10 s), so call it
from a `Task`. If the network fails, the cached
manifest is used. With no manifest at all, nothing is shown (`reason: .noManifest`).

A config fetch that misses the 1.5 s budget is not cancelled. `start()` goes on with the cached
manifest, and the fetch keeps running in the background for up to 30 s
(`IautiPlatform.lateConfigTimeout`). When it arrives, the manifest is cached and applied like
one that came in time: `state` changes (observers and `ObservableObject` see it),
`configOrigin` becomes `.network`, `onConfig` fires again and the update decision is
re-evaluated (with the store lookup when an update is due). A late manifest is dropped when a
newer `refresh()` has loaded since, and a late failure or invalid manifest is ignored. So an
install on a link that is always slower than 1.5 s still gets new rules and kill switches.

`IautiPlatform` is a `@MainActor` class. `ops.state` is readable synchronously. Observe it with
`ObservableObject` (SwiftUI), `ops.states()` (an `AsyncStream`) or `ops.onChange { … }`.

### IAUTI Platform Cloud, `identify` and check-ins

`PlatformCloud(key:)` fills three ports with one public key (`ipk_…`; keys from before the rename
start with `aop_` and still work). It ships inside the app like a Sentry DSN.

- **Manifest**: `GET /v1/manifest` with `If-None-Match`. The last manifest and its ETag are kept
  (in `UserDefaults`, or the `storage:` you pass), so after a relaunch a `304` costs a few bytes.
  Offline, the runtime keeps its cached manifest.
- **Feedback**: `POST /v1/reports` with the report and, next to it, the install id. Screenshots go
  as base64 (up to 3 × 5 MB). The offline queue retries 408, 429, 5xx and network errors.
- **Check-ins** (spec §12): after `start()`, after `refresh()`, when the final update decision
  changes and after `identify`. An unchanged check-in is skipped for 12 h
  (`IautiPlatform(app:presenceInterval:)`). A failed one is not queued; the next refresh sends a
  fresh one.

```swift
// after sign-in
await ops.identify(userId: user.id, traits: ["plan": "pro"])
// when the APNs token arrives
await ops.identify(pushToken: token.map { String(format: "%02x", $0) }.joined(), pushTokenType: .apns)
// on sign-out: the install stays counted, anonymously
await ops.resetIdentity()
```

`userId` and `pushToken` replace, `traits` merge. The identity is stored on the device and sent
with every check-in. `ops.presenceSnapshot()` returns what the next check-in would send.

With a push token the dashboard can remind outdated installs to update (Push reminders). Pass
`pushTokenType` (`.apns`, `.fcm` for Firebase Messaging, `.expo`) or let the server infer it. On a
tap, `UpdateNotification.open(userInfo:platform:)` opens the store link the reminder carries (else
`fallback:`, else this app's App Store page looked up by bundle id) and returns `false` for your
own notifications:

```swift
func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse) async {
  if await UpdateNotification.open(userInfo: response.notification.request.content.userInfo, platform: ops) { return }
  // your own notifications
}
```

Leave pieces out with `PlatformCloud(key:config:feedback:presence:)`, e.g. `config: false` to keep
Firebase Remote Config for the manifest. Self-hosted: `PlatformCloud(key:host:)`. Replies to a
report: `cloud.messages(threadToken:)` and `cloud.reply(threadToken:body:)`, with the token from
`SubmitResult.sent`.

### Feedback form

`.platformFeedback(ops, isPresented:)` from IautiPlatformUI is the ready-made form. To build your
own:

```swift
struct FeedbackForm: View {
  @EnvironmentObject var ops: IautiPlatform
  @State private var message = ""
  @State private var email = ""
  @State private var preview: FeedbackReport?
  @State private var status = ""

  var body: some View {
    Form {
      TextField("What happened?", text: $message, axis: .vertical)
      if ops.feedback.config.email != .hidden {
        TextField(ops.feedback.config.email == .required ? "Email" : "Email (optional)", text: $email)
      }
      if let preview {
        // Show the user everything that will be sent.
        Section("Also sent") {
          ForEach(preview.context.sorted(by: { $0.key < $1.key }), id: \.key) { Text("\($0.key): \($0.value)") }
          Text("App \(preview.app.version) (\(preview.app.build.map(String.init) ?? "-")), \(preview.app.platform) \(preview.app.osVersion ?? "")")
        }
      }
      Button("Send") {
        Task {
          let draft = FeedbackDraft(kind: .bug, message: message, email: email)
          switch await ops.feedback.submit(draft) {
          case .sent: status = "Thanks!"
          case .queued: status = "Saved. We will send it when you are online."
          case .invalid(let error): status = "Please check: \(error.rawValue)"
          }
        }
      }
      Text(status)
    }
    .task { preview = await ops.feedback.preview(FeedbackDraft(message: message)) }
  }
}
```

`submit` checks the draft first: `empty`, `too_long` (over `maxLength`), `email_required`,
`invalid_email`, and `no_sink` when no feedback sink is installed. A valid report is saved to the
offline queue on the device, then sent. Call `ops.feedback.flush()` when the app comes back to
the foreground; `start()` flushes too.

Add context lines with `ops.feedback.setContext("screen", "export")`. They are part of the
report, so the preview shows them.

### Feedback after an error or a shake

With `feedback.onError` or `feedback.shake` in the manifest, the SDK raises a **prompt**
(spec §9.1): `ops.state.feedbackPrompt`, a `FeedbackPrompt` with `trigger` (`.error`, `.shake`),
and for errors `errorName`, `eventId` and `source`. The ready-made way:

```swift
import IautiPlatformUI

RootView()
  .platformFeedbackPrompt(ops, strings: myPromptStrings, form: myFormStrings)

// anywhere an error is caught
do { try await sync() } catch { ops.feedback.reportError(error, source: "sync") }
```

- `reportError(_:eventId:source:)` raises a prompt only when the manifest sets `onError`,
  `start()` finished, no error prompt was raised in the last 5 minutes
  (`IautiPlatform(app:errorPromptCooldown:)`) and no fresher prompt is up. It returns whether it
  did. `reportError(name:eventId:source:)` takes a type name instead of the error.
- Only the error's type (`URLError`) is kept, never its message. Names, event ids and sources
  that do not look like identifiers are dropped. A report sent while the prompt is up gets
  `trigger: error`, `error.name`, `error.source` and `sentry.event` in its context, shown in the
  preview. `ops.feedback.dismissPrompt()` forgets the prompt; a sent report clears it.
- Shakes: `.platformFeedbackPrompt` detects them on iOS with UIKit motion events while it is on
  screen. A UIKit app uses `PlatformShakeWindow` (set `window.platform = ops`) or calls
  `ops.feedback.shake()` from its own `motionEnded`. A `ShakeSource` plugin (any other detector) is
  listened to only while someone watches the prompt (`ops.feedback.onPrompt { … }` or
  `ops.feedback.prompts()`) and the manifest sets `feedback.shake`.
- Your own UI: watch `ops.feedback.onPrompt { prompt in … }` (or `ops.state.feedbackPrompt` in
  SwiftUI), ask, and open your form; call `dismissPrompt()` when the user says no.
- With Sentry, `SentryPlugin(promptOnError:)` raises the prompt for every error Sentry captures;
  see [Sentry](#sentry).

#### Triggers, the screenshot and the user's switch

`feedback.triggers` (see [Concepts](concepts.md#feedback-and-privacy)) sets per trigger the
`action` (`.ask`, `.form`), `kind` and `screenshotMode`; the prompt carries them and, for mode
`attach`, `screenshot`, the screen captured when it fired.

- `.platformFeedbackPrompt` opens the form straight away for `.form` and asks first for `.ask`. The
  form shows the screenshot as a thumbnail with "Remove screenshot", and a switch per trigger the
  manifest lets users turn off. It also listens for system screenshots
  (`userDidTakeScreenshotNotification`) and installs its own screen capture.
- Your own UI: `ops.feedback.switches` (`[FeedbackTriggerSwitch]`, `trigger` and `on`),
  `ops.feedback.triggerEnabled(.shake)`, `ops.feedback.setTriggerEnabled(.shake, false)`
  (kept on the device), `ops.feedback.screenshotTaken()` to fire the screenshot trigger yourself.
  A `ScreenCapture` plugin replaces the capture; a `ScreenshotSource` plugin replaces the detector.
- Hooks get the prompt with the screenshot's data removed.

### Review moment

Call a moment when the user **finished** something, never after asking how they feel:

```swift
func exportFinished() async {
  let result = await ops.review.moment("export_done")
  // result.shown, result.reason: .ok, .minSessions, .cooldown, .updatePending, …
}
```

The manifest decides when a moment may show the prompt (sessions, days since install, once per
version, cooldown, yearly cap). The SDK skips it with `.updatePending` while a required or block
update is showing.

### Facts

Facts are extra values the manifest can target (`plan: "pro"`):

```swift
ops.setFact("plan", "pro")       // from your app, re-evaluates immediately
ops.use(Plugin(name: "plan", facts: [{ ["plan": await Store.currentPlan()] }]))  // collected at start
```

## Built-in plugins

| Plugin | Port | What it does |
|---|---|---|
| `PlatformCloud(key:host:config:feedback:presence:storage:transport:)` (IautiPlatformCloud) | config, feedback sink, presence | IAUTI Platform Cloud or a self-hosted server: manifest with ETag revalidation, reports with screenshots, check-ins, reply threads. |
| `StaticConfig(url:session:)` | config | GETs the manifest from any URL. Sends `If-None-Match` with the last ETag seen in this process; `304` keeps the cache. |
| `BundledConfig(data:)`, `BundledConfig(resource:bundle:)` | config | A manifest inside the app. For offline apps, previews and tests. |
| `WebhookSink(url:headers:name:acceptsAttachments:session:)` | feedback sink | POSTs each report as spec §11 JSON with `Idempotency-Key: <report id>`. 2xx is success (a `{"threadToken": "…"}` body is read). 408, 429 and 5xx are retried; other statuses give up. |
| `ITunesLookup(bundleId:country:session:)` | store version | Reads `https://itunes.apple.com/lookup?bundleId=…`, so the SDK never asks for an update the store does not serve yet, and remembers the App Store id for `ops.updates.storeURL` when the manifest has no `storeUrl`. Sends only the bundle id and country. |
| `StoreKitReview()` (IautiPlatformReview) | review presenter | `AppStore.requestReview(in:)` on iOS 16+ / macOS 13+, `SKStoreReviewController` before that, nothing on tvOS. |
| `UserDefaultsStorage(suiteName:)` | storage | The default. Pass an app group suite to share state with extensions. |
| `MemoryStorage()` | storage | In memory only. For tests and previews. |
| `SentryPlugin(…)` (IautiPlatformSentry) | hooks, context, sink, error source | See below. |
| `PlatformShakeWindow` (IautiPlatformUI, iOS) | — | A `UIWindow` that passes shakes to `ops.feedback.shake()`. |

Rules for combining plugins:

- `config`, `storeVersion`, `reviewPresenter`, `storage`, `presence`, `shake` and `errorSource`
  are single-claim: the last `use()` wins.
- Feedback sinks add up. The first is the **primary**: a report counts as sent when the primary
  accepts it. The others are mirrors, tried best effort (3 attempts).
- Facts providers, report context providers and hooks add up.
- A plugin whose `apiVersion` is higher than `Plugin.currentAPIVersion` (1) is refused; its name
  is in `ops.refusedPlugins` and an `onError` hook fires.

### Offline queue

Reports wait on the device until their sinks accept them. A retryable failure
(`PlatformError.retryable`, a `URLError`, a timeout) waits 30 s, then 1, 2, 4 … minutes, up to 6 h,
and gives up after 8 attempts for the primary. `PlatformError.permanent` gives up at once.
The same report id goes with every attempt, so sinks must ignore repeats. Keep attachments small
(a JPEG screenshot): the queue lives in the storage plugin, which is `UserDefaults` by default.

## Writing a plugin

A plugin is a `Plugin` value, or any type with `asPlugin()`. Fill only the ports you need.

### A config source

```swift
import IautiPlatform

/// Reads the manifest from Firebase Remote Config, Supabase storage, anything async.
struct RemoteConfigSource: ConfigSource, PlatformPlugin {
  let fetch: @Sendable () async throws -> String?

  func load(info: AppInfo) async throws -> Data? {
    // Return nil to keep the cached manifest. Throwing is fine: start() fails open.
    try await fetch().map { Data($0.utf8) }
  }

  func asPlugin() -> Plugin { Plugin(name: "remote-config", config: self) }
}
```

### A feedback sink

```swift
import IautiPlatform

struct LinearSink: FeedbackSink, PlatformPlugin {
  let name = "linear"
  let acceptsAttachments = false  // the SDK strips attachments for this sink
  let token: String

  func submit(_ report: FeedbackReport) async throws -> SinkResult {
    var request = URLRequest(url: URL(string: "https://api.example.com/issues")!)
    request.httpMethod = "POST"
    request.setValue(report.id, forHTTPHeaderField: "Idempotency-Key")
    request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
    request.httpBody = try report.jsonData()
    let (_, response) = try await URLSession.shared.data(for: request)
    switch (response as? HTTPURLResponse)?.statusCode ?? 0 {
    case 200..<300: return SinkResult(threadToken: nil)
    case 429, 500...: throw PlatformError.retryable("busy")
    default: throw PlatformError.permanent("rejected")
    }
  }

  func asPlugin() -> Plugin { Plugin(name: name, feedbackSinks: [self]) }
}
```

### Hooks

Hooks get ids and outcomes, never report text:

```swift
ops.use(Plugin(name: "analytics", hooks: Hooks(
  onUpdateOutcome: { result in Analytics.track("update_outcome", ["outcome": result.outcome.rawValue]) },
  onReportSent: { event in Analytics.track("feedback_sent", ["sink": event.sink ?? ""]) },
  onError: { event in Log.warning("platform \(event.stage): \(event.message)") }
)))
```

Available: `onConfig`, `onUpdateOutcome`, `onReportQueued`, `onReportSent`, `onReportFailed`,
`onReviewMoment`, `onError`, `onFeedbackPrompt`. They run on the main actor; keep them fast.

## Sentry

`IautiPlatformSentry` does not depend on sentry-cocoa, so SPM never makes you resolve it. You pass
closures that call your Sentry SDK, and, for `promptOnError`, forward captured events from
`beforeSend`:

```swift
import IautiPlatformSentry
import Sentry

let sentryErrors = SentryErrors()
SentrySDK.start { options in
  options.dsn = "https://…"
  options.beforeSend = { event in
    // Only the exception type and the event id are passed on. Return the event unchanged.
    sentryErrors.forward(
      eventId: event.eventId.sentryIdString, exceptionType: event.exceptions?.last?.type,
      isError: event.level == .error || event.level == .fatal, type: event.type)
    return event
  }
}

ops.use(SentryPlugin(
  setTag: { key, value in SentrySDK.configureScope { $0.setTag(value: value, key: key) } },
  lastEventId: { SentrySDK.lastEventId.sentryIdString },
  captureFeedback: { message, email, _ in SentrySDK.capture(feedback: SentryFeedback(message: message, name: nil, email: email)) },
  promptOnError: sentryErrors  // optional: offer the feedback form after a captured error
))
```

It tags every Sentry event with `platform.rule`, `platform.outcome` and `platform.manifest`, adds
`sentry.event` (the last event id) to the report context (the user sees it in the preview), and,
with `captureFeedback`, mirrors each report to Sentry User Feedback. With `promptOnError`, each error
or fatal event Sentry captures calls `ops.feedback.reportError` (manifest `feedback.onError`, at most
one prompt per 5 minutes); the report sent next carries that event as `sentry.event`, ahead of
`lastEventId`, and `error.source: sentry`. Transactions and feedback events (`type` set) are
ignored, and the prompt is raised after `beforeSend` returns. Leave `captureFeedback` and
`promptOnError` out to only tag and link. Check the exact Sentry calls against the sentry-cocoa version you use.

## Privacy

- Reading the manifest sends nothing about the user. `ITunesLookup` sends the bundle id and
  country only. Without `ITunesLookup` installed, the SDK makes the same lookup only when the
  user taps Update in `platformUpdatePrompt` and the manifest has no `storeUrl`.
- The install id is a random UUID created once and kept in storage. Only its SHA-256
  (`installHash`) is ever compared with the manifest (`installAllowlist`); the id itself never
  leaves the device. Rollouts hash the id locally.
- Feedback is sent only when the user taps send, and everything in the report is shown first
  (`preview`). With `email: hidden` the email is never sent.
- The package ships a `PrivacyInfo.xcprivacy`: no tracking, no collected data types, and the
  `UserDefaults` required-reason API with reason `CA92.1` (app-only data). If your feedback sink
  collects email addresses or user content, declare that in your **app's** privacy manifest and
  App Store privacy answers.

## Install source

`AppInfo.detectInstallSource()` is a heuristic: `dev` for DEBUG builds and the simulator,
`testflight` when the App Store receipt file is named `sandboxReceipt`, otherwise `appstore`.
When you let the SDK build `info` (`IautiPlatform(app:)`), it also asks StoreKit in the background
after `start()` (`AppInfo.resolveInstallSource()`, iOS 16 / macOS 13 / tvOS 16): the
`AppTransaction` environment `sandbox` is `testflight`, `production` is `appstore`, `xcode` is
`dev`. The answer is kept, so later launches evaluate rules with it from the start. Override it
when you know better:

```swift
var info = AppInfo.current(app: "suitcase")
info.installSource = "sideload"
let ops = IautiPlatform(app: "suitcase", info: info)
```

## Testing your app

Use `MemoryStorage()` and `BundledConfig(data:)`, and pass a fixed clock:

```swift
let ops = IautiPlatform(app: "suitcase", info: AppInfo(app: "suitcase", version: "1.0.0"), now: { fixedDate })
  .use(MemoryStorage())
  .use(BundledConfig(data: manifestJSON))
await ops.start()
```

The pure functions are public too: `evaluateUpdate`, `evaluateNotices`, `evaluateReview`,
`resolveFeedbackConfig`, `pickText`, `compareVersions`, `rolloutBucket`, `Manifest.parse`.
