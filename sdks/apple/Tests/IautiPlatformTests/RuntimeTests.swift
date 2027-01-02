import Foundation
import Testing

@testable import IautiPlatform
@testable import IautiPlatformSentry

@Suite("runtime")
@MainActor
struct RuntimeTests {
  // MARK: start

  @Test func startFailsOpenWhenConfigThrows() async {
    let errors = Recorder<ErrorEvent>()
    let ops = makeOps()
      .use(ThrowingConfig())
      .use(Plugin(name: "spy", hooks: Hooks(onError: { errors.append($0) })))
    await ops.start()
    #expect(ops.state.started)
    #expect(ops.updates.current == .noManifest)
    #expect(ops.state.configOrigin == .none)
    #expect(errors.all.contains { $0.stage == "config" })
  }

  @Test func startDoesNotWaitForASlowConfigAndUsesTheCache() async {
    let storage = MemoryStorage(["platform.test.manifest": baseManifest])
    let ops = makeOps(storage: storage).use(SlowConfig(seconds: 5, json: "{}"))
    let began = Date()
    await ops.start()
    let elapsed = Date().timeIntervalSince(began)
    #expect(elapsed < 2.5, "start took \(elapsed) s")
    #expect(ops.state.configOrigin == .cache)
    #expect(ops.state.manifestVersion == 7)
    #expect(ops.updates.current.outcome == .recommended)
  }

  @Test func slowFactsProviderIsSkipped() async {
    let ops = makeOps()
      .use(DataConfig(json: baseManifest))
      .use(Plugin(name: "slow-facts", facts: [{ await stubbornSleep(3); return ["plan": "pro"] }]))
      .use(Plugin(name: "fast-facts", facts: [{ ["documents": 120] }]))
    let began = Date()
    await ops.start()
    #expect(Date().timeIntervalSince(began) < 1.5)
    #expect(ops.facts["plan"] == nil)
    #expect(ops.facts["documents"] == .number(120))
  }

  @Test func networkManifestIsCachedAndInvalidOneKeepsCache() async {
    let storage = MemoryStorage()
    let first = makeOps(storage: storage).use(DataConfig(json: baseManifest))
    await first.start()
    #expect(first.state.configOrigin == .network)
    #expect(storage.get("platform.test.manifest") != nil)

    let second = makeOps(storage: storage).use(DataConfig(json: #"{"schemaVersion": 2}"#))
    await second.start()
    #expect(second.state.configOrigin == .cache)
    #expect(second.state.manifestVersion == 7)
  }

  @Test func installIdIsCreatedOnceAndSessionsCount() async {
    let storage = MemoryStorage()
    let a = makeOps(storage: storage)
    await a.start()
    let b = makeOps(storage: storage)
    await b.start()
    #expect(!a.installId.isEmpty)
    #expect(a.installId == b.installId)
    #expect(b.installHash == sha256Hex(b.installId))
    #expect(storage.get("platform.test.sessions") == "2")
  }

  // MARK: plugins

  @Test func singleClaimPortsLastUseWinsAndSinksAccumulate() async {
    let primary = ScriptedSink(name: "primary")
    let mirror = ScriptedSink(name: "mirror")
    let ops = makeOps()
      .use(DataConfig(json: #"{"schemaVersion": 1, "manifestVersion": 1}"#))
      .use(DataConfig(json: #"{"schemaVersion": 1, "manifestVersion": 2}"#))
      .use(primary)
      .use(mirror)
    await ops.start()
    #expect(ops.state.manifestVersion == 2)
    #expect(ops.sinkNames == ["primary", "mirror"])
  }

  @Test func refusesPluginsWithANewerAPIVersion() async {
    let errors = Recorder<ErrorEvent>()
    let ops = makeOps()
      .use(Plugin(name: "spy", hooks: Hooks(onError: { errors.append($0) })))
      .use(Plugin(name: "future", apiVersion: 2, config: DataConfig(json: baseManifest)))
    await ops.start()
    #expect(ops.refusedPlugins == ["future"])
    #expect(ops.manifest == nil)
    #expect(errors.all.contains { $0.stage == "plugin" })
  }

  // MARK: updates and notices

  @Test func dismissingARecommendedUpdateIsStoredPerTarget() async {
    let storage = MemoryStorage()
    let ops = makeOps(storage: storage).use(DataConfig(json: baseManifest))
    await ops.start()
    #expect(ops.updates.shouldShowBanner)
    #expect(ops.updates.text?.title == "Update verfügbar")
    #expect(ops.updates.storeURL?.absoluteString == "https://apps.apple.com/app/id1")
    ops.updates.dismiss()
    #expect(ops.updates.isDismissed)
    #expect(!ops.updates.shouldShowBanner)

    let again = makeOps(storage: storage).use(DataConfig(json: baseManifest))
    await again.start()
    #expect(again.updates.isDismissed)

    let newer = makeOps(storage: storage)
      .use(DataConfig(json: baseManifest.replacingOccurrences(of: "\"1.2.0\"", with: "\"1.3.0\"")))
    await newer.start()
    #expect(newer.updates.current.target == "1.3.0")
    #expect(!newer.updates.isDismissed)
  }

  @Test func dismissalsAreKeptPerPromptAndNewTextPromptsAgain() async {
    let storage = MemoryStorage()
    let a = makeOps(storage: storage).use(DataConfig(json: baseManifest))
    await a.start()
    let first = a.updates.promptKey
    a.updates.dismiss()  // A: 1.2.0

    let b = makeOps(storage: storage)
      .use(DataConfig(json: baseManifest.replacingOccurrences(of: "\"1.2.0\"", with: "\"1.3.0\"")))
    await b.start()
    #expect(b.updates.shouldShowBanner)
    b.updates.dismiss()  // B: 1.3.0

    let backToA = makeOps(storage: storage).use(DataConfig(json: baseManifest))
    await backToA.start()
    #expect(backToA.updates.promptKey == first)
    #expect(backToA.updates.isDismissed)  // dismissing B did not bring A back

    let newText = makeOps(storage: storage)
      .use(DataConfig(json: baseManifest.replacingOccurrences(of: "Update verfügbar", with: "Neue Version")))
    await newText.start()
    #expect(newText.updates.current.target == "1.2.0")
    #expect(newText.updates.promptKey != first)
    #expect(newText.updates.shouldShowBanner)
  }

  @Test func storeVersionLookupHoldsBackAnUpdateTheStoreCannotServe() async {
    struct Store: StoreVersionSource, PlatformPlugin {
      func latestVersion(info: AppInfo) async throws -> String? { "1.1.0" }
      func asPlugin() -> Plugin { Plugin(name: "store", storeVersion: self) }
    }
    let ops = makeOps().use(DataConfig(json: baseManifest)).use(Store())
    await ops.start()
    #expect(ops.updates.current.outcome == .none)
    #expect(ops.updates.current.reason == .storeNotReady)
    #expect(await ops.updates.check().reason == .storeNotReady)
  }

  @Test func aDueUpdateIsNeverPublishedBeforeTheStoreAnswers() async {
    final class Store: StoreVersionSource, PlatformPlugin, @unchecked Sendable {
      var live = "1.1.0"
      func latestVersion(info: AppInfo) async throws -> String? { live }
      func asPlugin() -> Plugin { Plugin(name: "store", storeVersion: self) }
    }
    let json = #"{ "schemaVersion": 1, "platforms": { "ios": { "minimum": "9.0.0" } } }"#
    let storage = MemoryStorage()
    await makeOps(storage: storage).use(DataConfig(json: json)).start()  // cached for the next launch
    let store = Store()
    let seen = Recorder<Outcome>()
    let ops = makeOps(storage: storage).use(DataConfig(json: json)).use(store)
      .use(Plugin(name: "spy", hooks: Hooks(onUpdateOutcome: { seen.append($0.outcome) })))
    await ops.start()
    #expect(!seen.all.contains(.required))
    #expect(ops.updates.current.reason == .storeNotReady)
    store.live = "9.0.0"
    await ops.refresh()
    #expect(ops.updates.current.outcome == .required)
  }

  @Test func aFactThatMakesAnUpdateDueAsksTheStore() async {
    let json = #"{ "schemaVersion": 1, "rules": [{ "id": "pro", "when": { "facts": [{ "fact": "plan", "eq": "pro" }] }, "outcome": "recommended", "target": "9.9.9" }] }"#
    let ops = makeOps().use(DataConfig(json: json)).use(VersionOnlyStore())
    await ops.start()
    ops.setFact("plan", "pro")
    #expect(await eventually(3) { ops.updates.current.ruleId == "pro" })
  }

  @Test func noticeDismissalIsPersistedAndStickyNoticesStay() async {
    let storage = MemoryStorage()
    let ops = makeOps(storage: storage).use(DataConfig(json: baseManifest))
    await ops.start()
    #expect(ops.notices.active.map(\.id) == ["maintenance", "sticky"])
    ops.notices.dismiss("maintenance")
    ops.notices.dismiss("sticky")
    #expect(ops.notices.active.map(\.id) == ["sticky"])

    let again = makeOps(storage: storage).use(DataConfig(json: baseManifest))
    await again.start()
    #expect(again.notices.active.map(\.id) == ["sticky"])
  }

  @Test func observersSeeChanges() async {
    let ops = makeOps().use(DataConfig(json: baseManifest))
    var seen: [Int] = []
    ops.onChange { seen.append($0.notices.count) }
    await ops.start()
    ops.notices.dismiss("maintenance")
    #expect(seen.last == 1)
    var iterator = ops.states().makeAsyncIterator()
    #expect(await iterator.next()?.notices.count == 1)
  }

  // MARK: review

  @Test func reviewMomentShowsOncePerVersion() async {
    let presenter = CountingPresenter()
    let moments = Recorder<ReviewEvent>()
    let ops = makeOps()
      .use(DataConfig(json: baseManifest))
      .use(presenter)
      .use(Plugin(name: "spy", hooks: Hooks(onReviewMoment: { moments.append($0) })))
    await ops.start()
    let first = await ops.review.moment("export_done")
    #expect(first.shown && first.reason == .ok)
    let second = await ops.review.moment("export_done")
    #expect(!second.shown && second.reason == .oncePerVersion)
    #expect(await ops.review.moment("nope").reason == .unknownMoment)
    #expect(presenter.count == 1)
    #expect(moments.all.map(\.reason) == [.ok, .oncePerVersion, .unknownMoment])
  }

  @Test func reviewMomentWaitsWhileAnUpdateIsRequired() async {
    let presenter = CountingPresenter()
    let old = AppInfo(app: "test", platform: "ios", version: "0.8.0")
    let ops = makeOps(info: old).use(DataConfig(json: baseManifest)).use(presenter)
    await ops.start()
    #expect(ops.updates.current.outcome == .required)
    let result = await ops.review.moment("export_done")
    #expect(!result.shown && result.reason == .updatePending)
    #expect(presenter.count == 0)
  }

  // MARK: feedback

  @Test func validation() async {
    let ops = makeOps().use(DataConfig(json: baseManifest))
    await ops.start()
    #expect(await ops.feedback.submit(FeedbackDraft(message: "   ")) == .invalid(.empty))
    #expect(await ops.feedback.submit(FeedbackDraft(message: String(repeating: "x", count: 51))) == .invalid(.tooLong))
    #expect(await ops.feedback.submit(FeedbackDraft(message: "hi", email: "nope")) == .invalid(.invalidEmail))
    #expect(await ops.feedback.submit(FeedbackDraft(message: "hi")) == .invalid(.noSink))

    let required = makeOps()
      .use(DataConfig(json: #"{"schemaVersion": 1, "feedback": {"email": "required"}}"#))
      .use(ScriptedSink(name: "s"))
    await required.start()
    #expect(await required.feedback.submit(FeedbackDraft(message: "hi")) == .invalid(.emailRequired))
    #expect(required.feedback.validate(FeedbackDraft(message: "hi", email: "a@b.co")) == nil)
  }

  @Test func previewShowsEverythingThatWillBeSent() async throws {
    let ops = makeOps()
      .use(DataConfig(json: baseManifest))
      .use(ScriptedSink(name: "s"))
      .use(Plugin(name: "ctx", reportContext: [{ ["screen": "export"] }]))
    await ops.start()
    ops.feedback.setContext("plan", "pro")
    let report = await ops.feedback.preview(
      FeedbackDraft(kind: .idea, message: "Add dark mode", email: " me@example.com "))
    #expect(report.kind == .idea)
    #expect(report.message == "Add dark mode")
    #expect(report.email == "me@example.com")
    #expect(report.context == ["screen": "export", "plan": "pro"])
    #expect(report.app.id == "test" && report.app.version == "1.0.0" && report.app.build == 10)
    #expect(report.app.locale == "de-AT" && report.app.osVersion == "17.4")
    #expect(report.app.installSource == "appstore")
    let roundTrip = try JSONDecoder().decode(FeedbackReport.self, from: JSONEncoder().encode(report))
    #expect(roundTrip.app == report.app)
    #expect(report.update.outcome == .recommended && report.update.manifestVersion == 7)

    let json = try #require(JSONValue.parse(report.jsonData()))
    #expect(json["update"]?["ruleId"] == .null)
    #expect(json["createdAt"]?.stringValue.flatMap(parseISODate) != nil)
    let noEmail = try #require(JSONValue.parse(await ops.feedback.preview(FeedbackDraft(message: "x")).jsonData()))
    #expect(noEmail["email"] == .null)
  }

  @Test func hiddenEmailIsNeverSent() async {
    let ops = makeOps()
      .use(DataConfig(json: #"{"schemaVersion": 1, "feedback": {"email": "hidden"}}"#))
      .use(ScriptedSink(name: "s"))
    await ops.start()
    #expect(await ops.feedback.preview(FeedbackDraft(message: "x", email: "me@example.com")).email == nil)
  }

  @Test func retryableFailureIsQueuedAndRetriedWithTheSameId() async {
    let clock = TestClock()
    let sink = ScriptedSink(name: "primary", script: [PlatformError.retryable("offline")])
    let failures = Recorder<ReportEvent>()
    let ops = makeOps(clock: clock)
      .use(sink)
      .use(Plugin(name: "spy", hooks: Hooks(onReportFailed: { failures.append($0) })))
    await ops.start()

    let result = await ops.feedback.submit(FeedbackDraft(message: "Export does nothing"))
    guard case .queued(let id) = result else {
      Issue.record("expected queued, got \(result)")
      return
    }
    #expect(ops.feedback.pendingCount == 1)
    #expect(failures.all.first?.willRetry == true)

    await ops.feedback.flush()  // backoff not over yet
    #expect(sink.receivedIds == [id])

    clock.advance(31)
    await ops.feedback.flush()
    #expect(sink.receivedIds == [id, id])
    #expect(sink.acceptedIds == [id])
    #expect(ops.feedback.pendingCount == 0)

    clock.advance(3600)
    await ops.feedback.flush()
    #expect(sink.receivedIds.count == 2)
  }

  @Test func concurrentFlushesDeliverOnce() async {
    let clock = TestClock()
    let sink = ScriptedSink(name: "primary", script: [PlatformError.retryable("offline")])
    let ops = makeOps(clock: clock).use(sink)
    await ops.start()
    _ = await ops.feedback.submit(FeedbackDraft(message: "hello"))
    clock.advance(60)
    async let a: Void = ops.feedback.flush()
    async let b: Void = ops.feedback.flush()
    _ = await (a, b)
    #expect(sink.acceptedIds.count == 1)
    #expect(sink.receivedIds.count == 2)
  }

  @Test func queueSurvivesRelaunch() async {
    let storage = MemoryStorage()
    let clock = TestClock()
    let offline = ScriptedSink(name: "primary", script: [URLError(.notConnectedToInternet)])
    let first = makeOps(storage: storage, clock: clock).use(offline)
    await first.start()
    let result = await first.feedback.submit(FeedbackDraft(message: "hello"))
    #expect(result.reportId != nil)

    clock.advance(60)
    let online = ScriptedSink(name: "primary")
    let second = makeOps(storage: storage, clock: clock).use(online)
    await second.start()
    #expect(second.state.pendingReports == 1)
    await second.feedback.flush()
    #expect(online.acceptedIds == [result.reportId!])
    #expect(second.feedback.pendingCount == 0)
  }

  @Test func permanentFailureIsDropped() async {
    let sink = ScriptedSink(name: "primary", script: [PlatformError.permanent("HTTP 400")])
    let failures = Recorder<ReportEvent>()
    let ops = makeOps().use(sink).use(Plugin(name: "spy", hooks: Hooks(onReportFailed: { failures.append($0) })))
    await ops.start()
    let result = await ops.feedback.submit(FeedbackDraft(message: "hello"))
    #expect(result.reportId != nil)
    #expect(ops.feedback.pendingCount == 0)
    #expect(failures.all.map(\.willRetry) == [false])
  }

  @Test func primaryDecidesSentAndMirrorsAreBestEffort() async {
    let clock = TestClock()
    let primary = ScriptedSink(name: "primary")
    let mirror = ScriptedSink(name: "mirror", acceptsAttachments: false, script: [PlatformError.retryable("down")])
    let sent = Recorder<ReportEvent>()
    let ops = makeOps(clock: clock)
      .use(primary)
      .use(mirror)
      .use(Plugin(name: "spy", hooks: Hooks(onReportSent: { sent.append($0) })))
    await ops.start()
    let shot = Attachment(filename: "screen.jpg", contentType: "image/jpeg", data: Data([1, 2, 3]))
    let result = await ops.feedback.submit(FeedbackDraft(message: "hello", attachments: [shot]))
    guard case .sent(let id, let token) = result else {
      Issue.record("expected sent, got \(result)")
      return
    }
    #expect(token == "thread-\(id.prefix(4))")
    #expect(ops.feedback.pendingCount == 0)
    #expect(primary.received.first?.attachments.count == 1)
    #expect(mirror.received.first?.attachments.isEmpty == true)

    clock.advance(31)
    await ops.feedback.flush()
    #expect(mirror.acceptedIds == [id])
    #expect(sent.all.map(\.sink) == ["primary", "mirror"])
  }

  // MARK: sentry

  @Test func sentryPluginTagsAddsContextAndMirrors() async {
    let tags = Recorder<String>()
    let captured = Recorder<String>()
    let primary = ScriptedSink(name: "primary")
    let ops = makeOps()
      .use(DataConfig(json: baseManifest))
      .use(primary)
      .use(
        SentryPlugin(
          setTag: { tags.append("\($0)=\($1)") },
          lastEventId: { "abc123" },
          captureFeedback: { message, _, context in captured.append("\(message)|\(context["sentry.event"] ?? "")") }))
    await ops.start()
    #expect(tags.all.contains("platform.manifest=7"))
    #expect(tags.all.contains("platform.outcome=recommended"))
    #expect(tags.all.contains("platform.rule=none"))
    let report = await ops.feedback.preview(FeedbackDraft(message: "x"))
    #expect(report.context["sentry.event"] == "abc123")
    _ = await ops.feedback.submit(FeedbackDraft(message: "crashed"))
    #expect(captured.all == ["crashed|abc123"])
    #expect(ops.sinkNames == ["primary", "sentry"])
  }

  // MARK: helpers

  @Test func timeoutReturnsEvenWhenTheOperationIgnoresCancellation() async {
    let began = Date()
    let result = await withTimeout(0.1) { await stubbornSleep(2); return 1 }
    #expect(Date().timeIntervalSince(began) < 1)
    if case .failure(let error) = result {
      #expect(error as? PlatformError == .timeout)
    } else {
      Issue.record("expected timeout")
    }
  }

  @Test func webhookRequestShape() throws {
    let report = FeedbackReport(
      id: "r1", kind: .bug, message: "m", email: nil, context: [:], attachments: [],
      app: .init(id: "a", platform: "ios", version: "1", build: nil, osVersion: nil, locale: nil),
      update: .init(ruleId: nil, outcome: .none, manifestVersion: nil),
      createdAt: Date(timeIntervalSince1970: 0))
    let text = String(decoding: try report.jsonData(), as: UTF8.self)
    #expect(text.contains(#""email":null"#))
    #expect(text.contains(#""createdAt":"1970-01-01T00:00:00Z""#))
    #expect(text.contains(#""build":null"#))
  }
}
