import Foundation
import Testing

@testable import IautiPlatform
@testable import IautiPlatformCloud

/// Reads the real manifest (GET only, writes nothing). Runs when `PLATFORM_E2E_KEY` is set:
/// `PLATFORM_E2E_KEY=ipk_… swift test --filter live`.
@Suite("live platform-api", .enabled(if: ProcessInfo.processInfo.environment["PLATFORM_E2E_KEY"] != nil))
struct LiveTests {
  final class Recording: HTTPTransport, @unchecked Sendable {
    let inner = URLSessionTransport()
    private let lock = NSLock()
    private var codes: [Int] = []
    var statuses: [Int] { lock.withLock { codes } }
    func send(_ request: URLRequest) async throws -> (Data, HTTPURLResponse) {
      let result = try await inner.send(request)
      lock.withLock { codes.append(result.1.statusCode) }
      return result
    }
  }

  @Test func manifestThenNotModified() async throws {
    let key = ProcessInfo.processInfo.environment["PLATFORM_E2E_KEY"]!
    let storage = MemoryStorage()
    let transport = Recording()
    let cloud = PlatformCloud(key: key, presence: false, storage: storage, transport: transport)
    let info = AppInfo(app: "e2e", platform: "ios", version: "0.0.1")
    let first = try #require(try await cloud.load(info: info))
    #expect(Manifest.parse(first) != nil)
    let etag = try #require(storage.snapshot.first(where: { $0.key.hasSuffix(".etag") })?.value)
    #expect(etag.contains("r"))
    // The second load revalidates; a 304 still hands back the same manifest.
    let second = try await cloud.load(info: info)
    #expect(second == first)
    #expect(transport.statuses == [200, 304])
  }
}
