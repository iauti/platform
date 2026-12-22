import Foundation
import Testing

@testable import IautiPlatform
@testable import IautiPlatformCloud

/// Answers requests from per-route scripts ("GET /v1/manifest") and records what was sent.
final class FakeTransport: HTTPTransport, @unchecked Sendable {
  struct Reply {
    var status: Int
    var body: String = ""
    var headers: [String: String] = [:]
    var error: Error?
  }

  private let lock = NSLock()
  private var scripts: [String: [Reply]] = [:]
  private(set) var requests: [URLRequest] = []

  /// Replies for one route, used in order; the last one repeats.
  func on(_ route: String, _ replies: Reply...) {
    lock.withLock { scripts[route, default: []].append(contentsOf: replies) }
  }

  func send(_ request: URLRequest) async throws -> (Data, HTTPURLResponse) {
    let route = "\(request.httpMethod ?? "GET") \(request.url!.path.replacingOccurrences(of: "/functions/v1/platform-api", with: ""))"
    let reply: Reply = lock.withLock {
      requests.append(request)
      var list = scripts[route] ?? [Reply(status: 404, body: #"{"error":"no such route"}"#)]
      let next = list.count > 1 ? list.removeFirst() : list[0]
      scripts[route] = list
      return next
    }
    if let error = reply.error { throw error }
    let response = HTTPURLResponse(url: request.url!, statusCode: reply.status, httpVersion: "HTTP/1.1", headerFields: reply.headers)!
    return (Data(reply.body.utf8), response)
  }

  var all: [URLRequest] { lock.withLock { requests } }
  func sent(_ route: String) -> [URLRequest] {
    all.filter { "\($0.httpMethod ?? "GET") \($0.url!.path.replacingOccurrences(of: "/functions/v1/platform-api", with: ""))" == route }
  }
}

func json(_ request: URLRequest) -> JSONValue? { request.httpBody.flatMap { JSONValue.parse($0) } }

final class TestClock: @unchecked Sendable {
  private let lock = NSLock()
  private var value = Date(timeIntervalSince1970: 1_800_000_000)
  var now: Date { lock.withLock { value } }
  func advance(_ seconds: TimeInterval) { lock.withLock { value += seconds } }
}

let key = "ipk_0123456789abcdef0123456789abcdef0123"
let manifest = """
  {"schemaVersion":1,"app":"test","manifestVersion":3,
   "platforms":{"ios":{"minimum":"0.9.0","latest":"1.2.0","storeUrl":"https://apps.apple.com/app/id1"}}}
  """
let info = AppInfo(
  app: "test", bundleId: "com.example.test", platform: "ios", version: "1.0.0", build: 10, osVersion: "26.1",
  region: "AT", locale: "de-AT", installSource: "testflight")

@MainActor
func makeOps(_ transport: FakeTransport, storage: MemoryStorage = MemoryStorage(), clock: TestClock = TestClock())
  -> IautiPlatform
{
  IautiPlatform(app: "test", info: info, now: { clock.now })
    .use(storage)
    .use(PlatformCloud(key: key, storage: storage, transport: transport))
}

/// Lets fire-and-forget check-ins finish: `checkIn()` waits for the one running.
@MainActor
func settle(_ ops: IautiPlatform) async {
  for _ in 0..<5 { await Task.yield() }
  await ops.checkIn()
}

@Suite("PlatformCloud manifest")
struct ManifestTests {
  @Test func sendsTheKeyAndRevalidatesWithTheETag() async throws {
    let t = FakeTransport()
    t.on("GET /v1/manifest", .init(status: 200, body: manifest, headers: ["ETag": #""r3""#]), .init(status: 304))
    let cloud = PlatformCloud(key: key, storage: MemoryStorage(), transport: t)

    let first = try await cloud.load(info: info)
    let second = try await cloud.load(info: info)

    let requests = t.sent("GET /v1/manifest")
    #expect(requests.count == 2)
    #expect(requests[0].url?.absoluteString == "https://vrikczqbetcgztgczzlt.supabase.co/functions/v1/platform-api/v1/manifest")
    #expect(requests[0].value(forHTTPHeaderField: "x-platform-key") == key)
    #expect(requests[0].value(forHTTPHeaderField: "Accept") == "application/json")
    #expect(requests[0].value(forHTTPHeaderField: "If-None-Match") == nil)
    #expect(requests[0].cachePolicy == .reloadIgnoringLocalCacheData)
    #expect(requests[1].value(forHTTPHeaderField: "If-None-Match") == #""r3""#)
    #expect(first == Data(manifest.utf8))
    #expect(second == first, "304 hands back the manifest it revalidated")
  }

  @Test func keepsTheETagAcrossLaunches() async throws {
    let storage = MemoryStorage()
    let t = FakeTransport()
    t.on("GET /v1/manifest", .init(status: 200, body: manifest, headers: ["ETag": #"W/"r3""#]), .init(status: 304))
    _ = try await PlatformCloud(key: key, storage: storage, transport: t).load(info: info)

    let relaunched = PlatformCloud(key: key, storage: storage, transport: t)
    let body = try await relaunched.load(info: info)
    #expect(t.sent("GET /v1/manifest").last?.value(forHTTPHeaderField: "If-None-Match") == #"W/"r3""#)
    #expect(body == Data(manifest.utf8))
  }

  @Test func selfHostedHostWithTrailingSlash() async throws {
    let t = FakeTransport()
    t.on("GET /v1/manifest", .init(status: 200, body: manifest))
    let cloud = PlatformCloud(key: key, host: URL(string: "https://ops.example.com/functions/v1/platform-api/")!, transport: t)
    _ = try await cloud.load(info: info)
    #expect(t.all.first?.url?.absoluteString == "https://ops.example.com/functions/v1/platform-api/v1/manifest")
  }

  @Test func errorsAreRetryableOrFinal() async {
    let t = FakeTransport()
    t.on(
      "GET /v1/manifest", .init(status: 503), .init(status: 401, body: #"{"error":"unknown key"}"#),
      .init(status: 0, error: URLError(.notConnectedToInternet)))
    let cloud = PlatformCloud(key: key, storage: MemoryStorage(), transport: t)
    await #expect(throws: PlatformError.retryable("manifest HTTP 503")) { try await cloud.load(info: info) }
    await #expect(throws: PlatformError.permanent("manifest HTTP 401")) { try await cloud.load(info: info) }
    await #expect(throws: PlatformError.retryable("/v1/manifest network error")) { try await cloud.load(info: info) }
  }

  @Test @MainActor func offlineStartKeepsTheCachedManifest() async {
    let storage = MemoryStorage()
    let t = FakeTransport()
    t.on("GET /v1/manifest", .init(status: 200, body: manifest, headers: ["ETag": #""r3""#]))
    t.on("POST /v1/check-in", .init(status: 204))
    await makeOps(t, storage: storage).start()

    let offline = FakeTransport()
    offline.on("GET /v1/manifest", .init(status: 0, error: URLError(.notConnectedToInternet)))
    offline.on("POST /v1/check-in", .init(status: 0, error: URLError(.notConnectedToInternet)))
    let ops = makeOps(offline, storage: storage)
    await ops.start()
    #expect(ops.manifest?.manifestVersion == 3)
    #expect(ops.state.update.outcome == .recommended)
  }
}

@Suite("PlatformCloud feedback")
@MainActor
struct FeedbackTests {
  @Test func postsTheReportWithTheInstallIdBesideIt() async throws {
    let t = FakeTransport()
    t.on("GET /v1/manifest", .init(status: 200, body: manifest))
    t.on("POST /v1/check-in", .init(status: 204))
    t.on("POST /v1/reports", .init(status: 201, body: #"{"threadToken":"abc123"}"#))
    let ops = makeOps(t)
    await ops.start()

    let png = Data([0x89, 0x50, 0x4E, 0x47])
    let result = await ops.feedback.submit(
      FeedbackDraft(
        kind: .idea, message: "Dark mode please", email: "me@example.com",
        attachments: [Attachment(filename: "screen.png", contentType: "image/png", data: png)]))

    #expect(result == .sent(reportId: result.reportId!, threadToken: "abc123"))
    let request = try #require(t.sent("POST /v1/reports").first)
    #expect(request.value(forHTTPHeaderField: "Content-Type") == "application/json")
    #expect(request.value(forHTTPHeaderField: "x-platform-key") == key)
    let body = try #require(json(request))
    #expect(body["installId"]?.stringValue == ops.installId)
    let report = try #require(body["report"])
    #expect(report["installId"] == nil, "the previewed report itself does not carry the install id")
    #expect(report["id"]?.stringValue == result.reportId)
    #expect(report["kind"]?.stringValue == "idea")
    #expect(report["message"]?.stringValue == "Dark mode please")
    #expect(report["email"]?.stringValue == "me@example.com")
    #expect(report["app"]?["version"]?.stringValue == "1.0.0")
    #expect(report["update"]?["outcome"]?.stringValue == "recommended")
    let attachment = try #require(report["attachments"]?.arrayValue?.first)
    #expect(attachment["data"]?.stringValue == png.base64EncodedString())
    #expect(attachment["contentType"]?.stringValue == "image/png")
    #expect(attachment["bytes"]?.numberValue == 4)
  }

  @Test func queuesOn5xxAndSendsTheSameReportLater() async throws {
    let clock = TestClock()
    let t = FakeTransport()
    t.on("GET /v1/manifest", .init(status: 200, body: manifest))
    t.on("POST /v1/check-in", .init(status: 204))
    t.on("POST /v1/reports", .init(status: 503), .init(status: 201, body: #"{"threadToken":"t1"}"#))
    let ops = makeOps(t, clock: clock)
    await ops.start()

    let first = await ops.feedback.submit(FeedbackDraft(message: "Crash on export"))
    guard case .queued(let id) = first else { Issue.record("expected queued, got \(first)"); return }
    #expect(ops.feedback.pendingCount == 1)

    clock.advance(31)
    await ops.feedback.flush()
    #expect(ops.feedback.pendingCount == 0)
    let ids = t.sent("POST /v1/reports").compactMap { json($0)?["report"]?["id"]?.stringValue }
    #expect(ids == [id, id], "the retry sends the same id (idempotency key)")
  }

  @Test func rejectedReportIsNotRetried() async {
    let clock = TestClock()
    let t = FakeTransport()
    t.on("POST /v1/reports", .init(status: 400, body: #"{"error":"report.message"}"#))
    t.on("POST /v1/check-in", .init(status: 204))
    let ops = makeOps(t, clock: clock)
    await ops.start()
    _ = await ops.feedback.submit(FeedbackDraft(message: "x"))
    clock.advance(3600)
    await ops.feedback.flush()
    #expect(t.sent("POST /v1/reports").count == 1)
    #expect(ops.feedback.pendingCount == 0)
  }

  @Test func threads() async throws {
    let t = FakeTransport()
    t.on(
      "GET /v1/threads/abc123",
      .init(
        status: 200,
        body: #"[{"id":"m1","from":"user","body":"Crash","at":"2026-12-22T10:00:00.000Z"},{"id":"m2","from":"team","body":"Fixed in 1.2","at":"2026-12-22T11:00:00.000Z"}]"#
      ))
    t.on("GET /v1/threads/unknown", .init(status: 404, body: #"{"error":"not found"}"#))
    t.on("POST /v1/threads/abc123", .init(status: 204))
    let cloud = PlatformCloud(key: key, storage: MemoryStorage(), transport: t)

    let messages = try await cloud.messages(threadToken: "abc123")
    #expect(messages.map(\.from) == [.user, .team])
    #expect(messages[1].body == "Fixed in 1.2")
    #expect(try await cloud.messages(threadToken: "unknown").isEmpty)
    try await cloud.reply(threadToken: "abc123", body: "  Thanks!  ")
    #expect(json(t.sent("POST /v1/threads/abc123")[0])?["body"]?.stringValue == "Thanks!")
  }
}

@Suite("PlatformCloud check-ins")
@MainActor
struct CheckInTests {
  @Test func startChecksInWithTheFinalDecision() async throws {
    let t = FakeTransport()
    t.on("GET /v1/manifest", .init(status: 200, body: manifest))
    t.on("POST /v1/check-in", .init(status: 204))
    let ops = makeOps(t)
    await ops.start()
    await settle(ops)

    let sent = t.sent("POST /v1/check-in")
    #expect(sent.count == 1)
    let body = try #require(json(sent[0]))
    #expect(body["installId"]?.stringValue == ops.installId)
    #expect(body["app"]?["id"]?.stringValue == "test")
    #expect(body["app"]?["version"]?.stringValue == "1.0.0")
    #expect(body["app"]?["build"]?.numberValue == 10)
    #expect(body["app"]?["installSource"]?.stringValue == "testflight")
    #expect(body["app"]?["region"]?.stringValue == "AT")
    #expect(body["sessions"]?.numberValue == 1)
    #expect(body["update"]?["outcome"]?.stringValue == "recommended")
    #expect(body["update"]?["target"]?.stringValue == "1.2.0")
    #expect(body["identity"] == nil)
    #expect(body["firstSeenAt"]?.stringValue == "2027-01-15T08:00:00Z")
  }

  @Test func refreshDoesNotRepeatAnUnchangedCheckIn() async {
    let clock = TestClock()
    let t = FakeTransport()
    t.on("GET /v1/manifest", .init(status: 200, body: manifest, headers: ["ETag": #""r3""#]), .init(status: 304))
    t.on("POST /v1/check-in", .init(status: 204))
    let ops = makeOps(t, clock: clock)
    await ops.start()
    await settle(ops)
    await ops.refresh()
    await ops.refresh()
    #expect(t.sent("POST /v1/check-in").count == 1)

    clock.advance(IautiPlatform.defaultPresenceInterval)
    await ops.refresh()
    #expect(t.sent("POST /v1/check-in").count == 2, "again once the interval passed")
  }

  @Test func newDecisionChecksInAgain() async throws {
    let t = FakeTransport()
    let newer = manifest.replacingOccurrences(of: #""minimum":"0.9.0""#, with: #""minimum":"1.1.0""#)
    t.on("GET /v1/manifest", .init(status: 200, body: manifest), .init(status: 200, body: newer))
    t.on("POST /v1/check-in", .init(status: 204))
    let ops = makeOps(t)
    await ops.start()
    await settle(ops)
    await ops.refresh()
    await settle(ops)
    let outcomes = t.sent("POST /v1/check-in").compactMap { json($0)?["update"]?["outcome"]?.stringValue }
    #expect(outcomes == ["recommended", "required"])
  }

  @Test func identifyForcesACheckInAndMergesTraits() async throws {
    let storage = MemoryStorage()
    let t = FakeTransport()
    t.on("GET /v1/manifest", .init(status: 200, body: manifest))
    t.on("POST /v1/check-in", .init(status: 204))
    let ops = makeOps(t, storage: storage)
    await ops.start()
    await settle(ops)

    await ops.identify(userId: "u_42", traits: ["plan": "pro"])
    await ops.identify(traits: ["seats": 3], pushToken: "apns-token")
    let sent = t.sent("POST /v1/check-in")
    #expect(sent.count == 3)
    let identity = try #require(json(sent[2])?["identity"])
    #expect(identity["userId"]?.stringValue == "u_42")
    #expect(identity["pushToken"]?.stringValue == "apns-token")
    #expect(identity["traits"]?["plan"]?.stringValue == "pro")
    #expect(identity["traits"]?["seats"]?.numberValue == 3)

    // Kept on the device: the next launch sends it without identify.
    let relaunched = makeOps(t, storage: storage)
    await relaunched.start()
    #expect(relaunched.identity?.userId == "u_42")

    await relaunched.resetIdentity()
    #expect(json(t.sent("POST /v1/check-in").last!)?["identity"] == nil)
    #expect(storage.get("platform.test.identity") == nil)
  }

  @Test func identifyBeforeStartIsSentWithTheFirstCheckIn() async throws {
    let t = FakeTransport()
    t.on("POST /v1/check-in", .init(status: 204))
    let ops = makeOps(t)
    await ops.identify(userId: "early")
    await ops.start()
    await settle(ops)
    let sent = t.sent("POST /v1/check-in")
    #expect(sent.count == 1)
    #expect(json(sent[0])?["identity"]?["userId"]?.stringValue == "early")
    #expect(json(sent[0])?["update"] == nil, "no manifest, no update decision")
  }

  @Test func failedCheckInIsSentOnTheNextRefresh() async {
    let t = FakeTransport()
    t.on("POST /v1/check-in", .init(status: 503), .init(status: 204))
    let ops = makeOps(t)
    await ops.start()
    await settle(ops)
    await ops.refresh()
    #expect(t.sent("POST /v1/check-in").count == 2)
  }

  @Test func presenceOffSendsNothing() async {
    let t = FakeTransport()
    t.on("GET /v1/manifest", .init(status: 200, body: manifest))
    let ops = IautiPlatform(app: "test", info: info)
      .use(MemoryStorage())
      .use(PlatformCloud(key: key, presence: false, storage: MemoryStorage(), transport: t))
    await ops.start()
    await ops.identify(userId: "u")
    #expect(t.sent("POST /v1/check-in").isEmpty)
    #expect(ops.manifest != nil)
  }
}
