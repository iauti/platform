import Foundation
import StoreKit
import Testing

@testable import IautiPlatform

final class RecordingPresence: PresenceSink, PlatformPlugin, @unchecked Sendable {
  let name = "recording-presence"
  private let lock = NSLock()
  private var items: [PresenceSnapshot] = []
  var snapshots: [PresenceSnapshot] { lock.withLock { items } }
  func report(_ snapshot: PresenceSnapshot) async throws { lock.withLock { items.append(snapshot) } }
  func asPlugin() -> Plugin { Plugin(name: name, presence: self) }
}

@Suite("presence")
@MainActor
struct PresenceTests {
  @Test func identityMergesTraitsAndReplacesTheRest() {
    let a = Identity(userId: "u1", traits: ["plan": "free", "seats": 1], pushToken: "t1")
    let b = a.merged(with: Identity(traits: ["plan": "pro"], pushToken: "t2"))
    #expect(b.userId == "u1")
    #expect(b.pushToken == "t2")
    #expect(b.traits == ["plan": "pro", "seats": 1])
  }

  @Test func aNewPushTokenBringsItsOwnType() throws {
    let a = Identity(pushToken: "ExponentPushToken[a]", pushTokenType: .expo)
    #expect(a.merged(with: Identity(userId: "u1")).pushTokenType == .expo)
    let b = a.merged(with: Identity(pushToken: "f0"))
    #expect(b.pushToken == "f0")
    #expect(b.pushTokenType == nil)
    #expect(a.merged(with: Identity(pushToken: "ab", pushTokenType: .apns)).pushTokenType == .apns)
    let stored = try JSONDecoder().decode(Identity.self, from: Data(#"{"pushToken":"x","pushTokenType":"hms"}"#.utf8))
    #expect(stored.pushToken == "x")
    #expect(stored.pushTokenType == nil)
  }

  @Test func updateRemindersFromUserInfo() {
    let info: [AnyHashable: Any] = [
      "aps": ["alert": ["title": "Update"]],
      "iauti": ["type": "update", "target": "1.3.0", "storeUrl": "https://apps.apple.com/app/id1"],
    ]
    #expect(UpdateNotification.parse(userInfo: info) == UpdateNotification(target: "1.3.0", storeUrl: "https://apps.apple.com/app/id1"))
    #expect(UpdateNotification.parse(userInfo: ["aps": ["alert": "hi"]]) == nil)
  }

  @Test func sinksGetTheInstallIdAsMeta() async {
    final class MetaSink: FeedbackSink, PlatformPlugin, @unchecked Sendable {
      let name = "meta"
      let acceptsAttachments = true
      var installIds: [String?] = []
      func submit(_ report: FeedbackReport) async throws -> SinkResult { SinkResult() }
      func submit(_ report: FeedbackReport, meta: SinkMeta) async throws -> SinkResult {
        installIds.append(meta.installId)
        return SinkResult()
      }
      func asPlugin() -> Plugin { Plugin(name: name, feedbackSinks: [self]) }
    }
    let sink = MetaSink()
    let ops = makeOps().use(sink)
    await ops.start()
    _ = await ops.feedback.submit(FeedbackDraft(message: "hi"))
    #expect(sink.installIds == [ops.installId])
  }

  @Test func checkInWaitsForStartAndCarriesTheSession() async {
    let presence = RecordingPresence()
    let ops = makeOps().use(DataConfig(json: baseManifest)).use(presence)
    #expect(await ops.checkIn() == false, "nothing before start")
    await ops.start()
    await ops.checkIn()
    #expect(presence.snapshots.count == 1)
    #expect(presence.snapshots.first?.sessions == 1)
    #expect(presence.snapshots.first?.update?.outcome == "recommended")
    #expect(await ops.checkIn(force: true))
    #expect(presence.snapshots.count == 2)
  }

  @Test func storeKitEnvironments() {
    guard #available(macOS 13, iOS 16, *) else { return }
    #expect(AppInfo.installSource(for: .production) == "appstore")
    #expect(AppInfo.installSource(for: .sandbox) == "testflight")
    #expect(AppInfo.installSource(for: .xcode) == "dev")
  }
}
