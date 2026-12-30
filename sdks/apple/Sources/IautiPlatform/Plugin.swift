import Foundation

/// Errors the SDK and its plugins throw.
public enum PlatformError: Error, Sendable, Equatable {
  /// Try again later (offline, 5xx, rate limited). The queue retries with backoff.
  case retryable(String)
  /// Never try again (rejected, 4xx). The queue drops the delivery.
  case permanent(String)
  /// An operation took longer than its budget.
  case timeout
}

// MARK: Ports

/// Where the manifest comes from. Return `nil` to keep the cached manifest (for example on HTTP 304).
public protocol ConfigSource: Sendable {
  func load(info: AppInfo) async throws -> Data?
}

/// What a sink returns once it accepted a report.
public struct SinkResult: Sendable, Hashable {
  /// An id the sink can use to continue the conversation (a ticket, a thread), if it has one.
  public var threadToken: String?
  public init(threadToken: String? = nil) { self.threadToken = threadToken }
}

/// What the runtime knows about the sender, kept out of the report itself (the user does not see
/// it in the preview).
public struct SinkMeta: Sendable, Hashable {
  /// The same random install id check-ins send, so a backend can link the report to its install.
  public var installId: String?
  public init(installId: String? = nil) { self.installId = installId }
}

/// Receives feedback reports. Throw `PlatformError.retryable` to be retried later and
/// `PlatformError.permanent` to give up. Treat `report.id` as an idempotency key.
public protocol FeedbackSink: Sendable {
  var name: String { get }
  var acceptsAttachments: Bool { get }
  func submit(_ report: FeedbackReport) async throws -> SinkResult
  /// What the queue calls. Implement it when the sink wants the install id; the default
  /// forwards to `submit(_:)`.
  func submit(_ report: FeedbackReport, meta: SinkMeta) async throws -> SinkResult
}

extension FeedbackSink {
  public func submit(_ report: FeedbackReport, meta: SinkMeta) async throws -> SinkResult {
    try await submit(report)
  }
}

/// Looks up the version the store serves now, so the SDK never asks for an update the store
/// cannot deliver yet.
public protocol StoreVersionSource: Sendable {
  func latestVersion(info: AppInfo) async throws -> String?
}

/// What the store knows about the app: the version it serves and where its page is.
public struct StoreListing: Sendable, Hashable {
  /// The version the store serves now.
  public var version: String?
  /// The numeric App Store id (`trackId`), when known.
  public var appStoreId: String?
  /// The store page (`trackViewUrl`), when known.
  public var url: String?

  public init(version: String? = nil, appStoreId: String? = nil, url: String? = nil) {
    self.version = version
    self.appStoreId = appStoreId
    self.url = url
  }

  /// The link that opens the store page: `itms-apps://apps.apple.com/app/id<id>` when the id is
  /// known (`https://apps.apple.com/app/id<id>` on macOS), else the page the store reported.
  public var storeURL: URL? {
    if let id = appStoreId, !id.isEmpty, id.allSatisfy(\.isNumber) {
      #if os(macOS)
        return URL(string: "https://apps.apple.com/app/id\(id)")
      #else
        return URL(string: "itms-apps://apps.apple.com/app/id\(id)")
      #endif
    }
    return url.flatMap(URL.init(string:))
  }
}

/// A store source that also reports the app's store page (`ITunesLookup`). The update prompt uses
/// it when the manifest has no `storeUrl`.
public protocol StoreListingSource: StoreVersionSource {
  func listing(info: AppInfo) async throws -> StoreListing?
}

extension StoreListingSource {
  public func latestVersion(info: AppInfo) async throws -> String? {
    try await listing(info: info)?.version
  }
}

/// Shows the platform's review prompt.
public protocol ReviewPresenter: Sendable {
  func requestReview() async
}

/// Small string storage for SDK state (install id, cache, queue, dismissals).
public protocol KeyValueStorage: Sendable {
  func get(_ key: String) -> String?
  func set(_ key: String, _ value: String)
  func remove(_ key: String)
}

/// Calls back when the user shakes the device. The runtime listens only while the app watches the
/// feedback prompt (`ops.feedback.onPrompt`) and the manifest sets `feedback.shake`.
public protocol ShakeSource: Sendable {
  /// Start listening; stop when the returned subscription is cancelled.
  @MainActor func onShake(_ listener: @escaping @MainActor () -> Void) -> PlatformSubscription
}

/// Calls back when the user takes a system screenshot (`UIApplication.userDidTakeScreenshotNotification`
/// on iOS). The runtime listens only while the app watches the prompt and the screenshot trigger is on.
public protocol ScreenshotSource: Sendable {
  @MainActor func onScreenshot(_ listener: @escaping @MainActor () -> Void) -> PlatformSubscription
}

/// Captures what the user sees, for triggers with `screenshot: attach` (spec §9.1).
/// `IautiPlatformUI` installs `PlatformScreenshot.capture` when nothing else is installed.
public protocol ScreenCapture: Sendable {
  @MainActor func capture() -> Attachment?
}

/// An error an error tracker captured: what was thrown and the tracker's event id, never the message.
public struct CapturedError: Sendable, Hashable {
  /// The error's type, e.g. `URLError`.
  public var errorName: String?
  /// The tracker's event id (Sentry), so a report links to the crash.
  public var eventId: String?
  public init(errorName: String? = nil, eventId: String? = nil) {
    self.errorName = errorName
    self.eventId = eventId
  }
}

/// An error tracker's captured errors (Sentry's `promptOnError`). The runtime listens while the
/// manifest sets `feedback.onError` and passes each one to `ops.feedback.reportError`.
public protocol ErrorSource: Sendable {
  /// Becomes the prompt's `source`, e.g. `sentry`.
  var name: String { get }
  @MainActor func onError(_ listener: @escaping @MainActor (CapturedError) -> Void) -> PlatformSubscription
}

/// Extra values for conditions (`plan: "pro"`). Each provider gets 300 ms.
public typealias FactsProvider = @Sendable () async -> Facts

/// Extra lines for feedback reports (`screen: "export"`). The user sees them before sending.
public typealias ReportContextProvider = @Sendable () async -> [String: String]

// MARK: Hooks

public enum ConfigOrigin: String, Sendable, Hashable { case none, cache, network }

public struct ConfigEvent: Sendable, Hashable {
  public var origin: ConfigOrigin
  public var manifestVersion: Int?
}

/// Ids and states only; hooks never see report text.
public struct ReportEvent: Sendable, Hashable {
  public var reportId: String
  public var sink: String?
  public var threadToken: String?
  public var error: String?
  public var willRetry: Bool
}

public struct ReviewEvent: Sendable, Hashable {
  public var momentId: String
  public var shown: Bool
  public var reason: ReviewReason
}

public struct ErrorEvent: Sendable, Hashable {
  /// `config`, `facts`, `store`, `plugin`, `storage`, `feedback`.
  public var stage: String
  public var message: String
}

/// Callbacks a plugin can register. They run on the main actor and must return quickly.
public struct Hooks: Sendable {
  public var onConfig: (@Sendable (ConfigEvent) -> Void)?
  public var onUpdateOutcome: (@Sendable (UpdateResult) -> Void)?
  public var onReportQueued: (@Sendable (ReportEvent) -> Void)?
  public var onReportSent: (@Sendable (ReportEvent) -> Void)?
  public var onReportFailed: (@Sendable (ReportEvent) -> Void)?
  public var onReviewMoment: (@Sendable (ReviewEvent) -> Void)?
  public var onError: (@Sendable (ErrorEvent) -> Void)?
  /// A feedback prompt was raised (shake, screenshot or error). Ids and names only: a pre-attached
  /// screenshot comes without its image data.
  public var onFeedbackPrompt: (@Sendable (FeedbackPrompt) -> Void)?

  public init(
    onConfig: (@Sendable (ConfigEvent) -> Void)? = nil,
    onUpdateOutcome: (@Sendable (UpdateResult) -> Void)? = nil,
    onReportQueued: (@Sendable (ReportEvent) -> Void)? = nil,
    onReportSent: (@Sendable (ReportEvent) -> Void)? = nil,
    onReportFailed: (@Sendable (ReportEvent) -> Void)? = nil,
    onReviewMoment: (@Sendable (ReviewEvent) -> Void)? = nil,
    onError: (@Sendable (ErrorEvent) -> Void)? = nil,
    onFeedbackPrompt: (@Sendable (FeedbackPrompt) -> Void)? = nil
  ) {
    self.onConfig = onConfig
    self.onUpdateOutcome = onUpdateOutcome
    self.onReportQueued = onReportQueued
    self.onReportSent = onReportSent
    self.onReportFailed = onReportFailed
    self.onReviewMoment = onReviewMoment
    self.onError = onError
    self.onFeedbackPrompt = onFeedbackPrompt
  }
}

// MARK: Plugin

/// Anything `IautiPlatform.use(_:)` accepts. Built-in plugins conform; so does `Plugin` itself.
public protocol PlatformPlugin: Sendable {
  func asPlugin() -> Plugin
}

/// A bundle of ports, providers and hooks.
///
/// Single-claim ports (`config`, `storeVersion`, `reviewPresenter`, `storage`, `presence`, `shake`,
/// `errorSource`, `screenshots`, `screenCapture`): the last `use()`
/// wins. Feedback sinks add up: the first one is the primary, the rest are mirrors.
public struct Plugin: PlatformPlugin {
  /// The plugin API this SDK speaks. Plugins asking for a higher version are refused.
  public static let currentAPIVersion = 1

  public var name: String
  public var apiVersion: Int
  public var config: (any ConfigSource)?
  public var feedbackSinks: [any FeedbackSink]
  public var storeVersion: (any StoreVersionSource)?
  public var reviewPresenter: (any ReviewPresenter)?
  public var storage: (any KeyValueStorage)?
  /// Receives check-ins (spec §12).
  public var presence: (any PresenceSink)?
  public var facts: [FactsProvider]
  public var reportContext: [ReportContextProvider]
  public var hooks: Hooks
  /// Device shakes for the feedback prompt.
  public var shake: (any ShakeSource)?
  /// Captured errors for the feedback prompt (Sentry).
  public var errorSource: (any ErrorSource)?
  /// System screenshots for the `screenshot` trigger.
  public var screenshots: (any ScreenshotSource)?
  /// Screen captures for `screenshot: attach`.
  public var screenCapture: (any ScreenCapture)?

  public init(
    name: String,
    apiVersion: Int = Plugin.currentAPIVersion,
    config: (any ConfigSource)? = nil,
    feedbackSinks: [any FeedbackSink] = [],
    storeVersion: (any StoreVersionSource)? = nil,
    reviewPresenter: (any ReviewPresenter)? = nil,
    storage: (any KeyValueStorage)? = nil,
    presence: (any PresenceSink)? = nil,
    facts: [FactsProvider] = [],
    reportContext: [ReportContextProvider] = [],
    hooks: Hooks = Hooks(),
    shake: (any ShakeSource)? = nil,
    errorSource: (any ErrorSource)? = nil,
    screenshots: (any ScreenshotSource)? = nil,
    screenCapture: (any ScreenCapture)? = nil
  ) {
    self.screenshots = screenshots
    self.screenCapture = screenCapture
    self.name = name
    self.apiVersion = apiVersion
    self.config = config
    self.feedbackSinks = feedbackSinks
    self.storeVersion = storeVersion
    self.reviewPresenter = reviewPresenter
    self.storage = storage
    self.presence = presence
    self.facts = facts
    self.reportContext = reportContext
    self.hooks = hooks
    self.shake = shake
    self.errorSource = errorSource
  }

  public func asPlugin() -> Plugin { self }
}

// MARK: Timeouts

/// Runs `operation` with a time budget. Returns as soon as the budget is spent, even when the
/// operation ignores cancellation (it is cancelled and left to finish on its own).
func withTimeout<T: Sendable>(
  _ seconds: Double, _ operation: @escaping @Sendable () async throws -> T
) async -> Result<T, Error> {
  let gate = Gate<Result<T, Error>>()
  return await withCheckedContinuation { (continuation: CheckedContinuation<Result<T, Error>, Never>) in
    gate.arm(continuation)
    let work = Task {
      do { gate.resume(.success(try await operation())) } catch { gate.resume(.failure(error)) }
    }
    let timer = Task {
      try? await Task.sleep(nanoseconds: UInt64(max(0, seconds) * 1_000_000_000))
      if gate.resume(.failure(PlatformError.timeout)) { work.cancel() }
    }
    gate.onFinish { timer.cancel() }
  }
}

private final class Gate<T: Sendable>: @unchecked Sendable {
  private let lock = NSLock()
  private var continuation: CheckedContinuation<T, Never>?
  private var done = false
  private var finish: (@Sendable () -> Void)?

  func arm(_ c: CheckedContinuation<T, Never>) {
    lock.lock()
    continuation = c
    lock.unlock()
  }

  func onFinish(_ f: @escaping @Sendable () -> Void) {
    lock.lock()
    if done {
      lock.unlock()
      f()
    } else {
      finish = f
      lock.unlock()
    }
  }

  @discardableResult func resume(_ value: T) -> Bool {
    lock.lock()
    guard !done, let c = continuation else {
      lock.unlock()
      return false
    }
    done = true
    continuation = nil
    let f = finish
    finish = nil
    lock.unlock()
    c.resume(returning: value)
    f?()
    return true
  }
}
