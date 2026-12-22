import Foundation

#if SWIFT_PACKAGE
  import IautiPlatform
#endif

/// IAUTI Platform Cloud (or your self-hosted IAUTI Platform server) in one plugin: the manifest,
/// feedback reports with screenshots, reply threads and install check-ins, authenticated with the
/// project's public key.
///
/// ```swift
/// let ops = IautiPlatform(app: "suitcase")
///   .use(PlatformCloud(key: "ipk_…"))     // self-hosted: PlatformCloud(key:host:)
/// await ops.start()
/// await ops.identify(userId: user.id, traits: ["plan": "pro"])
/// ```
///
/// - Manifest: `GET /v1/manifest` with `If-None-Match`; the last manifest and its ETag are kept on
///   the device, so a `304` after a relaunch costs a few bytes. Offline, the runtime keeps its
///   cached manifest.
/// - Feedback: `POST /v1/reports` with `{ report, installId }`, screenshots as base64 (up to 3 ×
///   5 MB; the server skips larger ones). The runtime's offline queue retries 408/429/5xx and
///   network errors; other statuses are final.
/// - Check-ins: `POST /v1/check-in` (spec §12). `ops.identify(…)` adds who the install is.
///
/// The key ships inside the app like a Sentry DSN: it can read this project's manifest and add
/// check-ins and reports, nothing else.
public final class PlatformCloud: ConfigSource, FeedbackSink, PresenceSink, PlatformPlugin, @unchecked Sendable {
  /// The hosted IAUTI Platform Cloud API. Self-hosters pass their own `host`.
  public static let defaultHost = URL(string: "https://vrikczqbetcgztgczzlt.supabase.co/functions/v1/platform-api")!

  public let name = "platform-cloud"
  public let acceptsAttachments = true
  public let key: String
  public let host: URL
  private let provides: (config: Bool, feedback: Bool, presence: Bool)
  private let transport: any HTTPTransport
  private let storage: any KeyValueStorage
  private let storagePrefix: String

  private let lock = NSLock()
  private var etag: String?
  private var lastManifest: Data?
  private var restored = false

  /// - Parameters:
  ///   - key: the project's public key (`ipk_…`) from the dashboard. Safe to ship in the app.
  ///   - host: base URL of the API. Default: IAUTI Platform Cloud.
  ///   - config, feedback, presence: leave out pieces you get elsewhere (keep Firebase Remote
  ///     Config for the manifest, or send no check-ins).
  ///   - storage: where the last manifest and its ETag are kept. Default: `UserDefaults`.
  ///   - transport: the HTTP layer (tests pass a fake).
  public init(
    key: String, host: URL? = nil, config: Bool = true, feedback: Bool = true, presence: Bool = true,
    storage: (any KeyValueStorage)? = nil, transport: (any HTTPTransport)? = nil
  ) {
    self.key = key
    var base = (host ?? Self.defaultHost).absoluteString
    while base.hasSuffix("/") { base.removeLast() }
    self.host = URL(string: base) ?? Self.defaultHost
    self.provides = (config, feedback, presence)
    self.storage = storage ?? UserDefaultsStorage()
    self.transport = transport ?? URLSessionTransport()
    self.storagePrefix = "platform-cloud.\(String(key.suffix(8))).manifest"
  }

  public func asPlugin() -> Plugin {
    Plugin(
      name: name,
      config: provides.config ? self : nil,
      feedbackSinks: provides.feedback ? [self] : [],
      presence: provides.presence ? self : nil)
  }

  // MARK: Manifest

  /// The live manifest; the cached copy on `304`. Throws on network errors and non-2xx answers,
  /// so the runtime keeps its own cache.
  public func load(info: AppInfo) async throws -> Data? {
    let (cachedTag, cachedBody) = cached()
    var headers: [String: String] = [:]
    if let cachedTag, cachedBody != nil { headers["If-None-Match"] = cachedTag }
    let (data, response) = try await call("GET", "/v1/manifest", headers: headers)
    if response.statusCode == 304 { return cachedBody }
    try check(response, "manifest")
    let tag = response.value(forHTTPHeaderField: "ETag")
    lock.withLock {
      etag = tag
      lastManifest = data
    }
    if let tag {
      storage.set(storagePrefix + ".etag", tag)
      storage.set(storagePrefix + ".body", String(decoding: data, as: UTF8.self))
    } else {
      storage.remove(storagePrefix + ".etag")
      storage.remove(storagePrefix + ".body")
    }
    return data
  }

  private func cached() -> (String?, Data?) {
    let needsRestore = lock.withLock { !restored }
    if needsRestore {
      let tag = storage.get(storagePrefix + ".etag")
      let body = storage.get(storagePrefix + ".body").map { Data($0.utf8) }
      lock.withLock {
        if !restored {
          restored = true
          if etag == nil { etag = tag }
          if lastManifest == nil { lastManifest = body }
        }
      }
    }
    return lock.withLock { (etag, lastManifest) }
  }

  // MARK: Feedback

  public func submit(_ report: FeedbackReport) async throws -> SinkResult {
    try await submit(report, meta: SinkMeta())
  }

  /// `POST /v1/reports`. The install id travels next to the report, not in it (the user previewed
  /// the report; the id only links it to the install's check-ins). Sending the same report id
  /// again is a no-op on the server.
  public func submit(_ report: FeedbackReport, meta: SinkMeta) async throws -> SinkResult {
    let body = try Self.reportBody(report, installId: meta.installId)
    let (data, response) = try await call("POST", "/v1/reports", body: body)
    try check(response, "report")
    return SinkResult(threadToken: JSONValue.parse(data)?["threadToken"]?.stringValue)
  }

  static func reportBody(_ report: FeedbackReport, installId: String?) throws -> Data {
    struct Body: Encodable {
      let report: FeedbackReport
      let installId: String?
      enum CodingKeys: String, CodingKey { case report, installId }
      func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(report, forKey: .report)
        try c.encodeIfPresent(installId, forKey: .installId)
      }
    }
    let encoder = JSONEncoder()
    encoder.outputFormatting = [.sortedKeys]
    return try encoder.encode(Body(report: report, installId: installId))
  }

  // MARK: Threads

  /// The conversation on a report the device sent (`SubmitResult.sent(_, threadToken:)`).
  /// An unknown token reads as no messages.
  public func messages(threadToken: String) async throws -> [ThreadMessage] {
    let (data, response) = try await call("GET", "/v1/threads/\(Self.pathComponent(threadToken))")
    if response.statusCode == 404 { return [] }
    try check(response, "thread")
    guard let list = JSONValue.parse(data)?.arrayValue else { return [] }
    return list.compactMap(ThreadMessage.init(json:))
  }

  /// Adds the user's answer to a report thread.
  public func reply(threadToken: String, body: String) async throws {
    let text = body.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !text.isEmpty else { return }
    let payload = try JSONEncoder().encode(["body": text])
    let (_, response) = try await call("POST", "/v1/threads/\(Self.pathComponent(threadToken))", body: payload)
    try check(response, "reply")
  }

  // MARK: Check-ins

  /// `POST /v1/check-in` with the spec §12 snapshot.
  public func report(_ snapshot: PresenceSnapshot) async throws {
    let (_, response) = try await call("POST", "/v1/check-in", body: try snapshot.jsonData())
    try check(response, "check-in")
  }

  // MARK: HTTP

  private func call(
    _ method: String, _ path: String, body: Data? = nil, headers: [String: String] = [:]
  ) async throws -> (Data, HTTPURLResponse) {
    guard let url = URL(string: host.absoluteString + path) else { throw PlatformError.permanent("bad URL") }
    var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 30)
    request.httpMethod = method
    request.setValue(key, forHTTPHeaderField: "x-platform-key")
    request.setValue("application/json", forHTTPHeaderField: "Accept")
    if let body {
      request.setValue("application/json", forHTTPHeaderField: "Content-Type")
      request.httpBody = body
    }
    for (name, value) in headers { request.setValue(value, forHTTPHeaderField: name) }
    do {
      return try await transport.send(request)
    } catch let error as PlatformError {
      throw error
    } catch is CancellationError {
      throw PlatformError.retryable("\(path) cancelled")
    } catch {
      // Offline, DNS, TLS, timeouts: try again later.
      throw PlatformError.retryable("\(path) network error")
    }
  }

  /// 2xx (and 304) pass. 408, 429 and 5xx: try again later. Anything else is final.
  private func check(_ response: HTTPURLResponse, _ what: String) throws {
    let status = response.statusCode
    if (200..<300).contains(status) || status == 304 { return }
    if status == 408 || status == 429 || status >= 500 { throw PlatformError.retryable("\(what) HTTP \(status)") }
    throw PlatformError.permanent("\(what) HTTP \(status)")
  }

  private static func pathComponent(_ value: String) -> String {
    value.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? value
  }
}

/// One message in a report thread.
public struct ThreadMessage: Sendable, Hashable, Identifiable {
  public enum Author: String, Sendable, Hashable { case user, team }
  public var id: String
  public var from: Author
  public var body: String
  public var at: Date

  public init(id: String, from: Author, body: String, at: Date) {
    self.id = id
    self.from = from
    self.body = body
    self.at = at
  }

  init?(json: JSONValue) {
    guard let id = json["id"]?.stringValue, let body = json["body"]?.stringValue,
      let from = json["from"]?.stringValue.flatMap(Author.init(rawValue:))
    else { return nil }
    self.init(id: id, from: from, body: body, at: json["at"]?.stringValue.flatMap(parseISODate) ?? Date(timeIntervalSince1970: 0))
  }
}
