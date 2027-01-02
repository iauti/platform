import Foundation

#if canImport(Combine)
  import Combine
#endif

/// Everything the UI needs, readable synchronously on the main actor.
public struct PlatformState: Sendable, Hashable {
  /// `start()` finished.
  public var started = false
  public var configOrigin: ConfigOrigin = .none
  public var manifestVersion: Int?
  public var update: UpdateResult = .noManifest
  /// Spec §6.1: identifies the current update prompt (outcome, rule, target and text).
  public var updatePromptKey: String?
  /// The user dismissed this recommended update (same rule, target and text; spec §6.1).
  public var updateDismissed = false
  public var notices: [Notice] = []
  public var feedback = FeedbackConfig()
  /// Reports whose primary sink has not accepted them yet.
  public var pendingReports = 0
  /// Spec §9.1: the current feedback prompt (shake, screenshot or error), or nil. Watch it with
  /// `ops.feedback.onPrompt` to also listen for shakes and system screenshots.
  public var feedbackPrompt: FeedbackPrompt?
  /// Triggers the user switched off on this device (`ops.feedback.setTriggerEnabled`).
  public var feedbackTriggersOff: Set<FeedbackTrigger> = []

  /// Spec §9.1: whether a trigger fires (feedback on, not `off` in the manifest, not switched off).
  public func feedbackTriggerFires(_ trigger: FeedbackTrigger) -> Bool {
    let t = feedback.trigger(trigger)
    return feedback.enabled && t.action != .off && !(t.userCanDisable && feedbackTriggersOff.contains(trigger))
  }

  /// The switches a form shows ("Shake to report a problem"): triggers on in the manifest with
  /// `userCanDisable`, in spec order.
  public var feedbackSwitches: [FeedbackTriggerSwitch] {
    guard feedback.enabled else { return [] }
    return FeedbackTrigger.allCases.compactMap { trigger in
      let t = feedback.trigger(trigger)
      guard t.action != .off, t.userCanDisable else { return nil }
      return FeedbackTriggerSwitch(trigger: trigger, on: !feedbackTriggersOff.contains(trigger))
    }
  }
}

/// The IAUTI Platform runtime: update rules, notices, feedback and review moments.
///
/// ```swift
/// let ops = IautiPlatform(app: "suitcase")
///   .use(StaticConfig(url: URL(string: "https://cdn.example.com/suitcase.json")!))
///   .use(WebhookSink(url: URL(string: "https://example.com/feedback")!))
/// await ops.start()
/// ```
@MainActor
public final class IautiPlatform {
  /// How long `start()` and `refresh()` wait for the config before going on with the cache.
  public static let configTimeout: Double = 1.5
  /// How long a config fetch that missed `configTimeout` may keep running in the background. When
  /// it arrives in time it is cached and applied (`onConfig` fires again with `.network`).
  public static let lateConfigTimeout: Double = 30
  public static let factsTimeout: Double = 0.3
  public static let storeTimeout: Double = 1.5
  public static let sinkTimeout: Double = 30
  public static let presenceTimeout: Double = 10
  /// Spec §12: an unchanged check-in is sent again after this long. Default 12 h.
  public static let defaultPresenceInterval: TimeInterval = 12 * 3600

  public let app: String
  public private(set) var info: AppInfo
  public private(set) var state = PlatformState() {
    willSet {
      #if canImport(Combine)
        if newValue != state { objectWillChange.send() }
      #endif
    }
    didSet { if state != oldValue { publish() } }
  }
  public private(set) var manifest: Manifest?
  public private(set) var facts: Facts = [:]
  public private(set) var installId = ""
  public private(set) var installHash = ""
  /// Names of plugins refused because they need a newer plugin API.
  public private(set) var refusedPlugins: [String] = []
  /// The store version from the last lookup, if any.
  public private(set) var storeVersion: String?
  /// The store page from the last lookup by a `StoreListingSource`, if any.
  public private(set) var storeListing: StoreListing?
  /// Used for the store link when the manifest has no `storeUrl` and the installed store source
  /// reports no page; nil means `ITunesLookup` for the install's region. Tests replace it.
  var fallbackListingSource: (any StoreListingSource)?
  /// What `identify` stored; sent with every check-in.
  public private(set) var identity: Identity?
  /// Spec §12: an unchanged check-in is sent again after this long.
  public var presenceInterval: TimeInterval
  /// Spec §9.1: at most one error prompt per this long, so an error loop never nags. Default 5 min.
  public var errorPromptCooldown: TimeInterval
  public static let defaultErrorPromptCooldown: TimeInterval = 5 * 60

  // Ports
  private var configSource: (any ConfigSource)?
  private var storeSource: (any StoreVersionSource)?
  private var presenter: (any ReviewPresenter)?
  private var storageOverride: (any KeyValueStorage)?
  private var presenceSink: (any PresenceSink)?
  private var shakeSource: (any ShakeSource)?
  private var errorSource: (any ErrorSource)?
  private var screenshotSource: (any ScreenshotSource)?
  private var screenCapture: (any ScreenCapture)?
  private var shakeSubscription: PlatformSubscription?
  private var screenshotSubscription: PlatformSubscription?
  private var errorSubscription: PlatformSubscription?
  private var promptWatchers: [UUID: @MainActor (FeedbackPrompt?) -> Void] = [:]
  private var lastErrorPromptAt: Date?
  private var checkInTask: Task<Bool, Never>?
  /// `info` came from `AppInfo.current`: refine its install source with StoreKit in the background.
  private let detectsInstallSource: Bool
  private var sinks: [any FeedbackSink] = []
  private var factProviders: [FactsProvider] = []
  private var contextProviders: [ReportContextProvider] = []
  private var hooks: [Hooks] = []

  // State
  private let now: @Sendable () -> Date
  private var storage: any KeyValueStorage = MemoryStorage()
  private var appFacts: Facts = [:]
  private var appContext: [String: String] = [:]
  private var sessions = 0
  private var firstSeenAt = Date()
  private var dismissedNotices: Set<String> = []
  private var dismissedUpdateKeys: [String] = []
  /// Dismissed update prompt keys kept (spec §6.1).
  public static let maxDismissedUpdates = 20
  private var prompts: [ReviewPrompt] = []
  private var queue: [QueuedReport] = []
  private var flushTask: Task<Void, Never>?
  private var retryTask: Task<Void, Never>?
  private var lastOutcomeKey: String?
  private var startTask: Task<Void, Never>?
  private var continuations: [UUID: AsyncStream<PlatformState>.Continuation] = [:]
  private var changeHandlers: [UUID: @MainActor (PlatformState) -> Void] = [:]

  /// - Parameters:
  ///   - app: the IAUTI Platform app id.
  ///   - info: what the app knows about itself; defaults to `AppInfo.current(app:)`.
  ///   - now: the clock (tests pass a fake one).
  ///   - presenceInterval: an unchanged check-in is sent again after this long (spec §12).
  ///   - errorPromptCooldown: at most one error prompt per this long (spec §9.1).
  public init(
    app: String, info: AppInfo? = nil, now: @escaping @Sendable () -> Date = { Date() },
    presenceInterval: TimeInterval = IautiPlatform.defaultPresenceInterval,
    errorPromptCooldown: TimeInterval = IautiPlatform.defaultErrorPromptCooldown
  ) {
    self.app = app
    self.info = info ?? AppInfo.current(app: app)
    self.detectsInstallSource = info == nil
    self.now = now
    self.presenceInterval = presenceInterval
    self.errorPromptCooldown = errorPromptCooldown
  }

  // MARK: Plugins

  /// Installs a plugin. Single-claim ports: the last one wins. Feedback sinks add up.
  @discardableResult
  public func use(_ plugin: some PlatformPlugin) -> IautiPlatform {
    let p = plugin.asPlugin()
    guard p.apiVersion <= Plugin.currentAPIVersion else {
      refusedPlugins.append(p.name)
      emitError("plugin", "\(p.name) needs plugin API \(p.apiVersion); this SDK speaks \(Plugin.currentAPIVersion)")
      return self
    }
    if let c = p.config { configSource = c }
    if let s = p.storeVersion { storeSource = s }
    if let r = p.reviewPresenter { presenter = r }
    if let s = p.storage { storageOverride = s }
    if let s = p.presence { presenceSink = s }
    if let s = p.shake { shakeSource = s }
    if let s = p.errorSource { errorSource = s }
    if let s = p.screenshots { screenshotSource = s }
    if let s = p.screenCapture { screenCapture = s }
    sinks.append(contentsOf: p.feedbackSinks)
    factProviders.append(contentsOf: p.facts)
    contextProviders.append(contentsOf: p.reportContext)
    hooks.append(p.hooks)
    return self
  }

  /// Names of the installed sinks, primary first.
  public var sinkNames: [String] { sinks.map(\.name) }

  // MARK: Lifecycle

  /// Loads the cache, collects facts, fetches the config and evaluates everything. Never throws.
  /// Worst case it waits for the config budget (1.5 s), the facts budget (300 ms, in parallel)
  /// and, when an update is due and a store source is installed, the store lookup (1.5 s), so
  /// about 3 s in all. A config that misses its budget is not cancelled: it is applied when it
  /// arrives (within `lateConfigTimeout`), unless a newer load finished first.
  /// Calling it again waits for the first run.
  public func start() async {
    if let startTask {
      await startTask.value
      return
    }
    let task = Task { await self.runStart() }
    startTask = task
    await task.value
  }

  private func runStart() async {
    storage = storageOverride ?? UserDefaultsStorage()
    loadPersisted()
    sessions += 1
    storage.set(key("sessions"), String(sessions))
    if detectsInstallSource, let cached = storage.get(key("installSource")), !cached.isEmpty {
      info.installSource = cached
    }
    evaluate()
    await load()
    state.started = true
    syncTriggers()
    Task { await self.flush() }
    Task { await self.checkIn() }
    if detectsInstallSource { Task { await self.refineInstallSource() } }
  }

  /// Fetches the config and the facts again, re-evaluates and checks in (spec §12). Call it when
  /// the app comes to the foreground.
  public func refresh() async {
    // Before or during `start()` (a foreground event at launch): one load is enough.
    guard startTask != nil, state.started else { return await start() }
    await load()
    await checkIn()
  }

  /// Increases on every load, so a late config never overwrites a newer one.
  private var configSeq = 0

  private func load() async {
    let info = self.info
    let source = configSource
    let providers = factProviders
    configSeq += 1
    let seq = configSeq
    async let fetched = Self.fetchConfig(source, info: info)
    async let collected = Self.collectFacts(providers)
    let ((configResult, late), factsResult) = await (fetched, collected)
    if let late {
      // Too slow for this start, but not lost: apply it when it arrives (the next refresh would
      // otherwise get a 304 for it and keep the stale cache).
      Task { [weak self] in
        let result = await late.value
        await self?.applyLateConfig(result, seq: seq)
      }
    }

    var merged: Facts = [:]
    for (facts, error) in factsResult {
      if let error { emitError("facts", error) }
      merged.merge(facts) { _, new in new }
    }
    facts = merged.merging(appFacts) { _, new in new }

    switch configResult {
    case .success(let data?):
      if let parsed = Manifest.parse(data) {
        manifest = parsed
        state.configOrigin = .network
        storage.set(key("manifest"), String(decoding: data, as: UTF8.self))
      } else {
        emitError("config", "invalid manifest; keeping the cached one")
      }
    case .success(nil):
      break  // not modified, or no source: keep the cache
    case .failure(let error):
      emitError("config", describe(error))
    }
    state.manifestVersion = manifest?.manifestVersion
    let event = ConfigEvent(origin: state.configOrigin, manifestVersion: manifest?.manifestVersion)
    hooks.forEach { $0.onConfig?(event) }

    await evaluateAndCheckStore()
  }

  private func evaluateAndCheckStore() async {
    evaluate()
    // Without the last answer: an update it held back may be in the store by now.
    if storeSource != nil, isDue(evaluateUpdate(manifest, context, facts: facts)) {
      await lookUpStoreVersion()
      evaluate()
    }
  }

  /// A config that missed `configTimeout`: cached and applied like an on-time one, unless a newer
  /// load started since. Failures and invalid manifests are dropped quietly (the on-time path
  /// already reported the timeout).
  private func applyLateConfig(_ result: Result<Data?, Error>, seq: Int) async {
    guard seq == configSeq, case .success(let data?) = result, let parsed = Manifest.parse(data) else { return }
    manifest = parsed
    state.configOrigin = .network
    state.manifestVersion = parsed.manifestVersion
    storage.set(key("manifest"), String(decoding: data, as: UTF8.self))
    let event = ConfigEvent(origin: .network, manifestVersion: parsed.manifestVersion)
    hooks.forEach { $0.onConfig?(event) }
    await evaluateAndCheckStore()
  }

  /// The config within `configTimeout`; on a timeout also the fetch, still running (up to
  /// `lateConfigTimeout` from its start).
  private nonisolated static func fetchConfig(
    _ source: (any ConfigSource)?, info: AppInfo
  ) async -> (Result<Data?, Error>, Task<Result<Data?, Error>, Never>?) {
    guard let source else { return (.success(nil), nil) }
    let work = Task { await withTimeout(lateConfigTimeout) { try await source.load(info: info) } }
    // Waiting on `work.value` and giving up does not cancel `work`.
    switch await withTimeout(configTimeout, { await work.value }) {
    case .success(let result): return (result, nil)
    case .failure(let error): return (.failure(error), work)
    }
  }

  private nonisolated static func collectFacts(_ providers: [FactsProvider]) async -> [(Facts, String?)] {
    await withTaskGroup(of: (Int, Facts, String?).self) { group in
      for (index, provider) in providers.enumerated() {
        group.addTask {
          switch await withTimeout(factsTimeout, { await provider() }) {
          case .success(let facts): return (index, facts, nil)
          case .failure: return (index, [:], "facts provider \(index) timed out")
          }
        }
      }
      var out = [(Facts, String?)](repeating: ([:], nil), count: providers.count)
      for await (index, facts, error) in group { out[index] = (facts, error) }
      return out
    }
  }

  /// The store source answered (or failed) at least once this launch.
  private var storeAnswered = false

  private func isDue(_ update: UpdateResult) -> Bool {
    update.outcome == .recommended || update.outcome == .required
  }

  private func lookUpStoreVersion() async {
    guard let source = storeSource else { return }
    defer { storeAnswered = true }
    let info = self.info
    if let listingSource = source as? any StoreListingSource {
      switch await withTimeout(Self.storeTimeout, { try await listingSource.listing(info: info) }) {
      case .success(let listing):
        storeVersion = listing?.version
        if let listing { storeListing = listing }
      case .failure(let error):
        storeVersion = nil
        emitError("store", describe(error))
      }
      return
    }
    switch await withTimeout(Self.storeTimeout, { try await source.latestVersion(info: info) }) {
    case .success(let version): storeVersion = version
    case .failure(let error):
      storeVersion = nil
      emitError("store", describe(error))
    }
  }

  /// Sets an app fact (`nil` removes it) and re-evaluates. App facts win over plugin facts.
  public func setFact(_ name: String, _ value: FactValue?) {
    appFacts[name] = value
    facts[name] = value
    evaluate()
  }

  // MARK: Evaluation

  public var context: EvalContext {
    EvalContext(
      platform: info.platform, version: info.version, build: info.build, osVersion: info.osVersion,
      region: info.region, locale: info.locale, installSource: info.installSource,
      installId: installId.isEmpty ? nil : installId, installHash: installHash.isEmpty ? nil : installHash,
      now: now())
  }

  /// A lookup started by `evaluate()` is on its way.
  private var storeAsked = false

  private func evaluate() {
    let ctx = context
    var update = evaluateUpdate(manifest, ctx, facts: facts, storeVersion: storeVersion)
    if isDue(update), storeSource != nil, !storeAnswered {
      // Keep the decision until the store's first answer, so a prompt never shows and vanishes
      // again (spec §6.1). A load asks the store itself; a fact set after it has to ask here.
      update = state.update
      if state.started, !storeAsked {
        storeAsked = true
        Task {
          await self.lookUpStoreVersion()
          self.evaluate()
        }
      }
    }
    state.update = update
    let promptKey = updatePromptKey(update)
    state.updatePromptKey = promptKey
    state.updateDismissed = update.outcome == .recommended && promptKey.map(dismissedUpdateKeys.contains) == true
    state.notices = evaluateNotices(manifest, ctx, facts: facts, dismissed: dismissedNotices)
    state.feedback = resolveFeedbackConfig(manifest, ctx, facts: facts)
    state.pendingReports = pendingCount
    syncTriggers()
    let outcomeKey = promptKey ?? "\(update.outcome.rawValue)|\(update.reason.rawValue)"
    if outcomeKey != lastOutcomeKey {
      lastOutcomeKey = outcomeKey
      hooks.forEach { $0.onUpdateOutcome?(update) }
      // The installs table shows the decision the app acts on: check in once it changes after
      // start (the store lookup finished, a refresh brought a new rule).
      if state.started { Task { await self.checkIn() } }
    }
  }

  // MARK: Persistence

  private func key(_ name: String) -> String { "platform.\(app).\(name)" }

  private func loadPersisted() {
    if let id = storage.get(key("installId")), !id.isEmpty {
      installId = id
    } else {
      installId = UUID().uuidString.lowercased()
      storage.set(key("installId"), installId)
    }
    installHash = sha256Hex(installId)
    sessions = storage.get(key("sessions")).flatMap { Int($0) } ?? 0
    if let raw = storage.get(key("firstSeenAt")), let seconds = Double(raw) {
      firstSeenAt = Date(timeIntervalSince1970: seconds)
    } else {
      firstSeenAt = now()
      storage.set(key("firstSeenAt"), String(firstSeenAt.timeIntervalSince1970))
    }
    dismissedNotices = Set(decode([String].self, key("notices.dismissed")) ?? [])
    dismissedUpdateKeys = decode([String].self, key("update.dismissedKeys")) ?? []
    // Before prompt keys only the last dismissed target was kept; its meaning cannot be carried over.
    storage.remove(key("update.dismissed"))
    prompts = decode([ReviewPrompt].self, key("review.prompts")) ?? []
    identity = decode(Identity.self, key("identity"))
    if !preStartIdentity.isEmpty {
      for op in preStartIdentity { identity = op.map { (identity ?? Identity()).merged(with: $0) } }
      preStartIdentity = []
      if let identity { save(identity, key("identity")) } else { storage.remove(key("identity")) }
    }
    queue = decode([QueuedReport].self, key("feedback.queue")) ?? []
    state.feedbackTriggersOff = Set(
      (decode([String].self, key("feedback.triggersOff")) ?? []).compactMap(FeedbackTrigger.init(rawValue:)))
    if let raw = storage.get(key("manifest")), let cached = Manifest.parse(Data(raw.utf8)) {
      manifest = cached
      state.configOrigin = .cache
      state.manifestVersion = cached.manifestVersion
    }
  }

  private func decode<T: Decodable>(_ type: T.Type, _ storageKey: String) -> T? {
    guard let raw = storage.get(storageKey) else { return nil }
    do {
      return try JSONDecoder().decode(T.self, from: Data(raw.utf8))
    } catch {
      emitError("storage", "could not read \(storageKey)")
      return nil
    }
  }

  private func save<T: Encodable>(_ value: T, _ storageKey: String) {
    guard let data = try? JSONEncoder().encode(value) else { return }
    storage.set(storageKey, String(decoding: data, as: UTF8.self))
  }

  // MARK: Check-ins and identity (spec §12)

  /// Tells the presence sink who this install is (after sign-in, when a push token arrives).
  /// `userId` and `pushToken` replace the stored values when given; `traits` merge. Kept on the
  /// device and sent with every check-in. Without a presence plugin it is only stored.
  /// `pushTokenType` says which service issued the token (`.apns` for the device token from
  /// `didRegisterForRemoteNotificationsWithDeviceToken`, `.fcm` for Firebase Messaging).
  public func identify(
    userId: String? = nil, traits: [String: JSONValue]? = nil, pushToken: String? = nil,
    pushTokenType: PushTokenType? = nil
  ) async {
    let next = Identity(userId: userId, traits: traits, pushToken: pushToken, pushTokenType: pushTokenType)
    identity = (identity ?? Identity()).merged(with: next)
    guard startTask != nil else { return preStartIdentity.append(next) }
    save(identity, key("identity"))
    await checkIn(force: true)
  }

  /// Forgets the identity (sign-out). The install stays counted, anonymously.
  public func resetIdentity() async {
    identity = nil
    guard startTask != nil else { return preStartIdentity.append(nil) }
    storage.remove(key("identity"))
    await checkIn(force: true)
  }

  /// `identify` (an identity) and `resetIdentity` (nil) calls made before `start` chose the
  /// storage; applied to the stored identity on start, in order.
  private var preStartIdentity: [Identity?] = []

  /// The check-in the presence sink would receive now; nil before `start`.
  public func presenceSnapshot() -> PresenceSnapshot? {
    guard !installId.isEmpty else { return nil }
    let update = manifest == nil ? nil : state.update
    return PresenceSnapshot(
      installId: installId,
      app: .init(
        id: app, platform: info.platform, version: info.version, build: info.build, osVersion: info.osVersion,
        locale: info.locale, region: info.region, installSource: info.installSource),
      sessions: max(1, sessions),
      firstSeenAt: firstSeenAt,
      update: update.map { .init(outcome: $0.outcome.rawValue, ruleId: $0.ruleId, target: $0.target) },
      identity: identity,
      at: now())
  }

  /// Sends a check-in now unless an identical one went out within `presenceInterval`. One at a
  /// time; returns whether one was sent. `start()` and `refresh()` call it for you.
  @discardableResult
  public func checkIn(force: Bool = false) async -> Bool {
    let previous = checkInTask
    let task = Task { () -> Bool in
      _ = await previous?.value
      return await self.sendCheckIn(force: force)
    }
    checkInTask = task
    return await task.value
  }

  private func sendCheckIn(force: Bool) async -> Bool {
    guard let sink = presenceSink, let snapshot = presenceSnapshot() else { return false }
    let dedup = snapshot.dedupKey
    let last = decode(LastCheckIn.self, key("presence"))
    guard
      checkInDue(
        lastKey: last?.key, lastAt: last.map { Date(timeIntervalSince1970: $0.at) }, key: dedup, now: now(),
        interval: presenceInterval, force: force)
    else { return false }
    switch await withTimeout(Self.presenceTimeout, { try await sink.report(snapshot) }) {
    case .success:
      save(LastCheckIn(key: dedup, at: now().timeIntervalSince1970), key("presence"))
      return true
    case .failure(let error):
      emitError("presence", describe(error))
      return false
    }
  }

  private struct LastCheckIn: Codable {
    var key: String
    var at: Double
  }

  /// StoreKit knows better than the receipt file name (TestFlight vs App Store vs Xcode). The
  /// answer is kept, so the next launch evaluates rules with it from the start.
  private func refineInstallSource() async {
    guard case .success(let detected?) = await withTimeout(5, { await AppInfo.resolveInstallSource() }) else {
      return
    }
    storage.set(key("installSource"), detected)
    guard detected != info.installSource else { return }
    info.installSource = detected
    evaluate()
    await checkIn()
  }

  // MARK: Observation

  /// A stream of state changes; starts with the current state.
  public func states() -> AsyncStream<PlatformState> {
    let id = UUID()
    return AsyncStream { continuation in
      continuation.yield(state)
      continuations[id] = continuation
      continuation.onTermination = { [weak self] _ in
        Task { @MainActor in self?.continuations[id] = nil }
      }
    }
  }

  /// Calls `handler` on every state change until the returned token is cancelled.
  @discardableResult
  public func onChange(_ handler: @escaping @MainActor (PlatformState) -> Void) -> PlatformSubscription {
    let id = UUID()
    changeHandlers[id] = handler
    return PlatformSubscription { [weak self] in
      Task { @MainActor in self?.changeHandlers[id] = nil }
    }
  }

  private func publish() {
    continuations.values.forEach { $0.yield(state) }
    changeHandlers.values.forEach { $0(state) }
  }

  // MARK: Hooks

  private func emitError(_ stage: String, _ message: String) {
    let event = ErrorEvent(stage: stage, message: message)
    hooks.forEach { $0.onError?(event) }
  }

  private func describe(_ error: Error) -> String {
    switch error {
    case PlatformError.timeout: "timed out"
    case PlatformError.retryable(let m), PlatformError.permanent(let m): m
    case let e as URLError: "network error \(e.code.rawValue)"
    default: String(describing: type(of: error))
    }
  }

  // MARK: Updates

  public var updates: Updates { Updates(ops: self) }

  @MainActor public struct Updates {
    let ops: IautiPlatform

    /// The current outcome. Show a blocking screen for `.required` and `.block`.
    public var current: UpdateResult { ops.state.update }
    /// The user dismissed this recommended update (same rule, target and text).
    public var isDismissed: Bool { ops.state.updateDismissed }
    /// Spec §6.1: show a one-time prompt once per key; new text for the same target is a new key.
    public var promptKey: String? { ops.state.updatePromptKey }
    /// `.recommended`, not dismissed, and this launch's config load has finished (`started`), so
    /// the text is the freshest this launch has.
    public var shouldShowBanner: Bool { current.outcome == .recommended && !isDismissed && ops.state.started }
    /// The store page: the manifest's `storeUrl` first, else the page the last store lookup
    /// reported (`itms-apps://apps.apple.com/app/id<id>` when the App Store id is known).
    public var storeURL: URL? { current.storeUrl.flatMap(URL.init(string:)) ?? ops.storeListing?.storeURL }

    /// `storeURL`, looking the app up by bundle id when nothing is known yet: with the installed
    /// store source when it reports pages (`ITunesLookup`), else with `ITunesLookup` for the
    /// install's region. Waits at most the store budget (1.5 s); nil when the store does not
    /// know the app.
    public func resolveStoreURL() async -> URL? {
      if let url = storeURL { return url }
      let source: any StoreListingSource =
        ops.storeSource as? any StoreListingSource ?? ops.fallbackListingSource
        ?? ITunesLookup(country: ops.info.region)
      let info = ops.info
      switch await withTimeout(IautiPlatform.storeTimeout, { try await source.listing(info: info) }) {
      case .success(let listing?):
        ops.storeListing = listing
        return listing.storeURL
      case .success(nil): return nil
      case .failure(let error):
        ops.emitError("store", ops.describe(error))
        return nil
      }
    }
    /// The message in the device locale.
    public var text: TextEntry? { pickText(current.message, locale: ops.info.locale) }

    /// Looks up the store version (when a source is installed) and re-evaluates.
    @discardableResult
    public func check() async -> UpdateResult {
      await ops.lookUpStoreVersion()
      ops.evaluate()
      return current
    }

    /// Hides a recommended update until its rule, target or text changes (spec §6.1). Keeps the
    /// 20 most recent dismissals. Required and block outcomes cannot be dismissed.
    public func dismiss() {
      guard current.outcome == .recommended, let key = promptKey else { return }
      var keys = ops.dismissedUpdateKeys.filter { $0 != key }
      keys.append(key)
      ops.dismissedUpdateKeys = Array(keys.suffix(IautiPlatform.maxDismissedUpdates))
      ops.save(ops.dismissedUpdateKeys, ops.key("update.dismissedKeys"))
      ops.evaluate()
    }
  }

  // MARK: Notices

  public var notices: Notices { Notices(ops: self) }

  @MainActor public struct Notices {
    let ops: IautiPlatform

    public var active: [Notice] { ops.state.notices }

    public func text(for notice: Notice) -> TextEntry? { pickText(notice.text, locale: ops.info.locale) }

    /// Hides a notice for good. Ignored for notices that are not dismissible.
    public func dismiss(_ id: String) {
      if let notice = active.first(where: { $0.id == id }), !notice.dismissible { return }
      ops.dismissedNotices.insert(id)
      ops.save(Array(ops.dismissedNotices).sorted(), ops.key("notices.dismissed"))
      ops.evaluate()
    }
  }

  // MARK: Review

  public var review: Review { Review(ops: self) }

  @MainActor public struct Review {
    let ops: IautiPlatform

    /// Call when the user finished something worth celebrating. Shows the store prompt only
    /// when the manifest's moment allows it (spec §8).
    @discardableResult
    public func moment(_ id: String) async -> (shown: Bool, reason: ReviewReason) {
      let result = await decide(id)
      let event = ReviewEvent(momentId: id, shown: result.shown, reason: result.reason)
      ops.hooks.forEach { $0.onReviewMoment?(event) }
      return result
    }

    private func decide(_ id: String) async -> (shown: Bool, reason: ReviewReason) {
      let outcome = ops.state.update.outcome
      if outcome == .required || outcome == .block { return (false, .updatePending) }
      let ctx = ops.context
      let history = ReviewHistory(sessions: ops.sessions, firstSeenAt: ops.firstSeenAt, prompts: ops.prompts)
      let decision = evaluateReview(ops.manifest, ctx, facts: ops.facts, moment: id, history: history)
      guard decision.show else { return (false, decision.reason) }
      guard let presenter = ops.presenter else { return (false, .noPresenter) }
      ops.prompts.append(ReviewPrompt(at: ctx.now, version: ctx.version))
      ops.prompts = ops.prompts.filter { ctx.now.timeIntervalSince($0.at) < 400 * 86_400 }
      ops.save(ops.prompts, ops.key("review.prompts"))
      await presenter.requestReview()
      return (true, .ok)
    }
  }

  // MARK: Feedback

  public var feedback: Feedback { Feedback(ops: self) }

  @MainActor public struct Feedback {
    let ops: IautiPlatform

    public var config: FeedbackConfig { ops.state.feedback }
    /// Reports whose primary sink has not accepted them yet.
    public var pendingCount: Int { ops.pendingCount }

    /// Adds a line to every report's context (`nil` removes it). The user sees it before sending.
    public func setContext(_ key: String, _ value: String?) { ops.appContext[key] = value }

    /// Checks a draft without sending it.
    public func validate(_ draft: FeedbackDraft) -> FeedbackValidationError? {
      if case .failure(let error) = validateFeedbackDraft(draft, config: config) { return error }
      if ops.sinks.isEmpty { return .noSink }
      return nil
    }

    /// The exact report `submit` would send. Show it to the user.
    public func preview(_ draft: FeedbackDraft) async -> FeedbackReport {
      let email = (try? validateFeedbackDraft(draft, config: config).get()) ?? nil
      return await ops.buildReport(draft, email: email)
    }

    /// Validates, saves to the offline queue and tries the sinks once.
    public func submit(_ draft: FeedbackDraft) async -> SubmitResult {
      let email: String?
      switch validateFeedbackDraft(draft, config: config) {
      case .failure(let error): return .invalid(error)
      case .success(let e): email = e
      }
      guard !ops.sinks.isEmpty else { return .invalid(.noSink) }
      let report = await ops.buildReport(draft, email: email)
      ops.setPrompt(nil)
      ops.enqueue(report)
      await ops.flush()
      if let token = ops.primaryResults[report.id] { return .sent(reportId: report.id, threadToken: token) }
      return .queued(reportId: report.id)
    }

    /// Tries every queued delivery whose backoff has passed.
    public func flush() async { await ops.flush() }

    // MARK: Prompts (spec §9.1)

    /// The current prompt (shake or error), or nil. Also `ops.state.feedbackPrompt`.
    public var prompt: FeedbackPrompt? { ops.state.feedbackPrompt }

    /// Calls `handler` with the current prompt now and on every change. While at least one watcher
    /// is registered and the manifest sets `feedback.shake`, the installed `ShakeSource` listens.
    @discardableResult
    public func onPrompt(_ handler: @escaping @MainActor (FeedbackPrompt?) -> Void) -> PlatformSubscription {
      let id = UUID()
      ops.promptWatchers[id] = handler
      ops.syncTriggers()
      handler(ops.state.feedbackPrompt)
      return PlatformSubscription { [weak ops] in
        Task { @MainActor in
          ops?.promptWatchers[id] = nil
          ops?.syncTriggers()
        }
      }
    }

    /// The prompt as a stream, starting with the current one. Watches like `onPrompt`.
    public func prompts() -> AsyncStream<FeedbackPrompt?> {
      AsyncStream { continuation in
        let subscription = onPrompt { continuation.yield($0) }
        continuation.onTermination = { _ in subscription.cancel() }
      }
    }

    /// After an error (a caught error, a failed sync): raises an error prompt when the manifest
    /// sets `feedback.onError`, `start()` finished, no error prompt was raised within
    /// `errorPromptCooldown` and no fresher prompt is up. Only the error's type is kept, never its
    /// message. `eventId` links the report to the crash; `source` is a short label (`sync`).
    /// Returns whether a prompt was raised.
    @discardableResult
    public func reportError(_ error: (any Error)?, eventId: String? = nil, source: String? = nil) -> Bool {
      ops.raiseError(name: error.map(PromptFilter.name(of:)), eventId: eventId, source: source)
    }

    /// `reportError` with the error's type name, e.g. from a crash reporter.
    @discardableResult
    public func reportError(name: String?, eventId: String? = nil, source: String? = nil) -> Bool {
      ops.raiseError(name: name, eventId: eventId, source: source)
    }

    /// The device was shaken: raises a shake prompt when the shake trigger fires. For apps that
    /// detect shakes themselves (`motionEnded`); `ShakeSource` plugins call it for you.
    @discardableResult
    public func shake() -> Bool { ops.raiseTrigger(.shake) }

    /// The user took a system screenshot: raises a screenshot prompt when that trigger fires. For
    /// apps that observe `userDidTakeScreenshotNotification` themselves.
    @discardableResult
    public func screenshotTaken() -> Bool { ops.raiseTrigger(.screenshot) }

    /// Whether a trigger fires now: on in the manifest, feedback enabled, not switched off by the user.
    public func triggerEnabled(_ trigger: FeedbackTrigger) -> Bool { ops.state.feedbackTriggerFires(trigger) }

    /// The user's own switch for a trigger, kept on the device. Applies only where the manifest
    /// sets `userCanDisable`; the manifest's `off` always wins.
    public func setTriggerEnabled(_ trigger: FeedbackTrigger, _ on: Bool) {
      var off = ops.state.feedbackTriggersOff
      if on { off.remove(trigger) } else { off.insert(trigger) }
      guard off != ops.state.feedbackTriggersOff else { return }
      ops.state.feedbackTriggersOff = off
      ops.save(FeedbackTrigger.allCases.filter(off.contains).map(\.rawValue), ops.key("feedback.triggersOff"))
      ops.syncTriggers()
    }

    /// The switches a form shows ("Shake to report a problem"). Also `ops.state.feedbackSwitches`.
    public var switches: [FeedbackTriggerSwitch] { ops.state.feedbackSwitches }

    /// Captures the screen with the installed `ScreenCapture`, when the manifest allows screenshots.
    public func captureScreen() -> Attachment? {
      guard config.screenshot else { return nil }
      return ops.screenCapture?.capture()
    }

    /// Installs `capture` unless a plugin installed a `ScreenCapture`. `IautiPlatformUI` calls it.
    public func installDefaultScreenCapture(_ capture: some ScreenCapture) {
      if ops.screenCapture == nil { ops.screenCapture = capture }
    }

    /// The user declined or closed the form: forget the prompt.
    public func dismissPrompt() { ops.setPrompt(nil) }
  }

  private func setPrompt(_ prompt: FeedbackPrompt?) {
    guard state.feedbackPrompt != prompt else { return }
    state.feedbackPrompt = prompt
    promptWatchers.values.forEach { $0(prompt) }
  }

  private func raise(_ prompt: FeedbackPrompt) {
    setPrompt(prompt)
    var event = prompt
    event.screenshot?.data = nil
    hooks.forEach { $0.onFeedbackPrompt?(event) }
  }

  /// The prompt `trigger` raises as the manifest configures it. With `screenshot: attach` the
  /// screen is captured now, before anything covers it.
  private func prompt(for trigger: FeedbackTrigger, at: Date) -> FeedbackPrompt {
    let t = state.feedback.trigger(trigger)
    return FeedbackPrompt(
      trigger: trigger, action: t.action == .form ? .form : .ask, at: at, kind: t.kind,
      screenshot: t.screenshot == .attach ? feedback.captureScreen() : nil, screenshotMode: t.screenshot)
  }

  private func raiseTrigger(_ trigger: FeedbackTrigger) -> Bool {
    guard state.feedbackTriggerFires(trigger) else { return false }
    raise(prompt(for: trigger, at: now()))
    return true
  }

  private func raiseError(name: String?, eventId: String?, source: String?) -> Bool {
    guard state.started, state.feedbackTriggerFires(.error) else { return false }
    let at = now()
    if let last = lastErrorPromptAt, at.timeIntervalSince(last) < errorPromptCooldown { return false }
    // Leave a prompt the user may be answering right now (a fresh shake) alone.
    if let current = state.feedbackPrompt, at.timeIntervalSince(current.at) < errorPromptCooldown { return false }
    lastErrorPromptAt = at
    var prompt = prompt(for: .error, at: at)
    prompt.eventId = PromptFilter.token(eventId)
    prompt.errorName = PromptFilter.errorName(name)
    prompt.source = PromptFilter.token(source)
    raise(prompt)
    return true
  }

  /// Listens for shakes and system screenshots while the prompt is watched and those triggers
  /// fire, and for captured errors while the error trigger fires. Follows manifest changes and the
  /// user's switches.
  private func syncTriggers() {
    let wantShake = shakeSource != nil && !promptWatchers.isEmpty && state.feedbackTriggerFires(.shake)
    if wantShake, shakeSubscription == nil, let source = shakeSource {
      shakeSubscription = source.onShake { [weak self] in _ = self?.raiseTrigger(.shake) }
    } else if !wantShake, let subscription = shakeSubscription {
      shakeSubscription = nil
      subscription.cancel()
    }
    let wantScreenshots =
      screenshotSource != nil && !promptWatchers.isEmpty && state.feedbackTriggerFires(.screenshot)
    if wantScreenshots, screenshotSubscription == nil, let source = screenshotSource {
      screenshotSubscription = source.onScreenshot { [weak self] in _ = self?.raiseTrigger(.screenshot) }
    } else if !wantScreenshots, let subscription = screenshotSubscription {
      screenshotSubscription = nil
      subscription.cancel()
    }
    let wantErrors = errorSource != nil && state.started && state.feedbackTriggerFires(.error)
    if wantErrors, errorSubscription == nil, let source = errorSource {
      let name = source.name
      errorSubscription = source.onError { [weak self] error in
        _ = self?.raiseError(name: error.errorName, eventId: error.eventId, source: name)
      }
    } else if !wantErrors, let subscription = errorSubscription {
      errorSubscription = nil
      subscription.cancel()
    }
  }


  private func buildReport(_ draft: FeedbackDraft, email: String?) async -> FeedbackReport {
    var context: [String: String] = [:]
    for provider in contextProviders {
      if case .success(let lines) = await withTimeout(Self.factsTimeout, { await provider() }) {
        context.merge(lines) { _, new in new }
      }
    }
    // The prompt's event id wins over a plugin's last event id: it is the error the user saw.
    if let prompt = state.feedbackPrompt { context.merge(prompt.context) { _, new in new } }
    context.merge(appContext) { _, new in new }
    let update = state.update
    return FeedbackReport(
      id: UUID().uuidString.lowercased(),
      kind: draft.kind,
      message: draft.message,
      email: email,
      context: context,
      attachments: state.feedback.screenshot || draft.attachments.isEmpty ? draft.attachments : [],
      app: .init(
        id: app, platform: info.platform, version: info.version, build: info.build,
        osVersion: info.osVersion, locale: info.locale, installSource: info.installSource),
      update: .init(ruleId: update.ruleId, outcome: update.outcome, manifestVersion: manifest?.manifestVersion),
      createdAt: now())
  }

  // MARK: Queue

  /// threadToken (or nil) per report id whose primary accepted it, for `submit`'s answer.
  private var primaryResults: [String: String?] = [:]

  private var pendingCount: Int { queue.filter { $0.primary?.state == .pending }.count }

  private func enqueue(_ report: FeedbackReport) {
    queue.append(QueuedReport(report: report, deliveries: sinks.map { Delivery(sink: $0.name) }))
    persistQueue()
    let event = ReportEvent(reportId: report.id, sink: nil, threadToken: nil, error: nil, willRetry: true)
    hooks.forEach { $0.onReportQueued?(event) }
  }

  private func persistQueue() {
    save(queue, key("feedback.queue"))
    state.pendingReports = pendingCount
  }

  private func flush() async {
    while let running = flushTask { await running.value }
    let task = Task {
      await self.flushPass()
      self.flushTask = nil
    }
    flushTask = task
    await task.value
    scheduleRetry()
  }

  private func flushPass() async {
    let clock = now().timeIntervalSince1970
    for item in queue {
      for (index, delivery) in item.deliveries.enumerated()
      where delivery.state == .pending && delivery.nextAttemptAt <= clock {
        guard let sink = sinks.first(where: { $0.name == delivery.sink }) else {
          update(item.report.id, index) { $0.state = .failed }
          continue
        }
        var stripped = item.report
        if !sink.acceptsAttachments { stripped.attachments = [] }
        let report = stripped
        let meta = SinkMeta(installId: installId.isEmpty ? nil : installId)
        let outcome = await withTimeout(Self.sinkTimeout) { try await sink.submit(report, meta: meta) }
        let isPrimary = index == 0
        switch outcome {
        case .success(let result):
          update(item.report.id, index) {
            $0.state = .sent
            $0.attempts += 1
            $0.threadToken = result.threadToken
          }
          if isPrimary { primaryResults[item.report.id] = .some(result.threadToken) }
          let event = ReportEvent(
            reportId: item.report.id, sink: sink.name, threadToken: result.threadToken, error: nil, willRetry: false)
          hooks.forEach { $0.onReportSent?(event) }
        case .failure(let error):
          let attempts = delivery.attempts + 1
          let limit = isPrimary ? RetryPolicy.primaryMaxAttempts : RetryPolicy.mirrorMaxAttempts
          let retry = RetryPolicy.isRetryable(error) && attempts < limit
          update(item.report.id, index) {
            $0.attempts = attempts
            if retry {
              $0.nextAttemptAt = self.now().timeIntervalSince1970 + RetryPolicy.backoff(afterAttempt: attempts)
            } else {
              $0.state = .failed
            }
          }
          let event = ReportEvent(
            reportId: item.report.id, sink: sink.name, threadToken: nil, error: describe(error), willRetry: retry)
          hooks.forEach { $0.onReportFailed?(event) }
        }
      }
    }
    queue.removeAll(where: \.isFinished)
    persistQueue()
  }

  private func update(_ reportId: String, _ index: Int, _ change: (inout Delivery) -> Void) {
    guard let i = queue.firstIndex(where: { $0.report.id == reportId }), index < queue[i].deliveries.count else {
      return
    }
    change(&queue[i].deliveries[index])
    persistQueue()
  }

  private func scheduleRetry() {
    retryTask?.cancel()
    let next = queue.flatMap(\.deliveries).filter { $0.state == .pending }.map(\.nextAttemptAt).min()
    guard let next else { return }
    let delay = max(1, next - now().timeIntervalSince1970)
    retryTask = Task { [weak self] in
      try? await Task.sleep(nanoseconds: UInt64(delay * 1_000_000_000))
      guard !Task.isCancelled else { return }
      await self?.flush()
    }
  }
}

/// Cancels an `onChange` registration.
public final class PlatformSubscription: Sendable {
  private let cancelAction: @Sendable () -> Void
  /// `cancel` runs when the subscription is cancelled. Plugins (shake and error sources) make their own.
  public init(_ cancel: @escaping @Sendable () -> Void) { cancelAction = cancel }
  public func cancel() { cancelAction() }
}

#if canImport(Combine)
  extension IautiPlatform: ObservableObject {}
#endif
