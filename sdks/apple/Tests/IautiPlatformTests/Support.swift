import Foundation

@testable import IautiPlatform

final class TestClock: @unchecked Sendable {
  private let lock = NSLock()
  private var value: Date
  init(_ start: Date = Date(timeIntervalSince1970: 1_800_000_000)) { value = start }
  var now: Date {
    lock.lock()
    defer { lock.unlock() }
    return value
  }
  func advance(_ seconds: TimeInterval) {
    lock.lock()
    value += seconds
    lock.unlock()
  }
}

/// Thread-safe list for recording calls from `@Sendable` closures.
final class Recorder<T: Sendable>: @unchecked Sendable {
  private let lock = NSLock()
  private var items: [T] = []
  func append(_ item: T) {
    lock.lock()
    items.append(item)
    lock.unlock()
  }
  var all: [T] {
    lock.lock()
    defer { lock.unlock() }
    return items
  }
}

struct DataConfig: ConfigSource, PlatformPlugin {
  let json: String
  func load(info: AppInfo) async throws -> Data? { Data(json.utf8) }
  func asPlugin() -> Plugin { Plugin(name: "data-config", config: self) }
}

struct ThrowingConfig: ConfigSource, PlatformPlugin {
  func load(info: AppInfo) async throws -> Data? { throw URLError(.notConnectedToInternet) }
  func asPlugin() -> Plugin { Plugin(name: "throwing-config", config: self) }
}

/// Waits `seconds` and ignores cancellation, like a badly written plugin.
struct SlowConfig: ConfigSource, PlatformPlugin {
  let seconds: Double
  let json: String
  func load(info: AppInfo) async throws -> Data? {
    await stubbornSleep(seconds)
    return Data(json.utf8)
  }
  func asPlugin() -> Plugin { Plugin(name: "slow-config", config: self) }
}

func stubbornSleep(_ seconds: Double) async {
  await withCheckedContinuation { (c: CheckedContinuation<Void, Never>) in
    DispatchQueue.global().asyncAfter(deadline: .now() + seconds) { c.resume() }
  }
}

/// A sink that follows a script of results, then succeeds.
final class ScriptedSink: FeedbackSink, PlatformPlugin, @unchecked Sendable {
  let name: String
  let acceptsAttachments: Bool
  private let lock = NSLock()
  private var script: [Error?]
  private(set) var received: [FeedbackReport] = []
  private(set) var accepted: [String] = []

  init(name: String, acceptsAttachments: Bool = true, script: [Error?] = []) {
    self.name = name
    self.acceptsAttachments = acceptsAttachments
    self.script = script
  }

  func submit(_ report: FeedbackReport) async throws -> SinkResult {
    let next: Error? = lock.withLock {
      received.append(report)
      let next = script.isEmpty ? nil : script.removeFirst()
      if next == nil { accepted.append(report.id) }
      return next
    }
    if let next { throw next }
    return SinkResult(threadToken: "thread-\(report.id.prefix(4))")
  }

  var receivedIds: [String] {
    lock.lock()
    defer { lock.unlock() }
    return received.map(\.id)
  }

  var acceptedIds: [String] {
    lock.lock()
    defer { lock.unlock() }
    return accepted
  }

  func asPlugin() -> Plugin { Plugin(name: name, feedbackSinks: [self]) }
}

final class CountingPresenter: ReviewPresenter, PlatformPlugin, @unchecked Sendable {
  private let lock = NSLock()
  private var value = 0
  var count: Int {
    lock.lock()
    defer { lock.unlock() }
    return value
  }
  func requestReview() async {
    lock.withLock { value += 1 }
  }
  func asPlugin() -> Plugin { Plugin(name: "counting-presenter", reviewPresenter: self) }
}

let testInfo = AppInfo(
  app: "test", bundleId: "com.example.test", platform: "ios", version: "1.0.0", build: 10,
  osVersion: "17.4", region: "AT", locale: "de-AT", installSource: "appstore")

@MainActor
func makeOps(
  storage: MemoryStorage = MemoryStorage(), clock: TestClock = TestClock(), info: AppInfo = testInfo
) -> IautiPlatform {
  let now: @Sendable () -> Date = { clock.now }
  return IautiPlatform(app: "test", info: info, now: now).use(storage)
}

let baseManifest = """
  {
    "schemaVersion": 1,
    "app": "test",
    "manifestVersion": 7,
    "platforms": {
      "ios": {
        "minimum": "0.9.0",
        "latest": "1.2.0",
        "storeUrl": "https://apps.apple.com/app/id1",
        "message": { "en": { "title": "Update available" }, "de": { "title": "Update verfügbar" } }
      }
    },
    "notices": [
      { "id": "maintenance", "text": { "en": { "title": "Sync paused" } } },
      { "id": "sticky", "dismissible": false, "text": { "en": { "title": "Always" } } }
    ],
    "feedback": { "email": "optional", "maxLength": 50 },
    "review": { "moments": [{ "id": "export_done" }] }
  }
  """

/// A system-screenshot source and a screen capture the test drives by hand.
@MainActor
final class FakeScreen: ScreenshotSource, ScreenCapture, PlatformPlugin, @unchecked Sendable {
  private var listeners: [UUID: @MainActor () -> Void] = [:]
  var listening: Int { listeners.count }
  var captures = 0

  nonisolated func asPlugin() -> Plugin { Plugin(name: "fake-screen", screenshots: self, screenCapture: self) }

  func onScreenshot(_ listener: @escaping @MainActor () -> Void) -> PlatformSubscription {
    let id = UUID()
    listeners[id] = listener
    return PlatformSubscription { [weak self] in Task { @MainActor in self?.listeners[id] = nil } }
  }

  func capture() -> Attachment? {
    captures += 1
    return Attachment(filename: "screen.jpg", contentType: "image/jpeg", data: Data([0, 0, 0]))
  }

  func fire() { listeners.values.forEach { $0() } }
}
