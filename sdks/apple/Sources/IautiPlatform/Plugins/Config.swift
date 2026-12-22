import Foundation

/// Reads the manifest from any HTTPS URL (the IAUTI Platform CDN, S3, a GitHub Pages file).
///
/// Sends `If-None-Match` with the last ETag it saw in this process; a `304` keeps the cached
/// manifest. Nothing about the user is sent.
public actor StaticConfig: ConfigSource, PlatformPlugin {
  public nonisolated let url: URL
  private let session: URLSession
  private var etag: String?

  public init(url: URL, session: URLSession = .shared) {
    self.url = url
    self.session = session
  }

  public func load(info: AppInfo) async throws -> Data? {
    var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 10)
    request.setValue("application/json", forHTTPHeaderField: "Accept")
    if let etag { request.setValue(etag, forHTTPHeaderField: "If-None-Match") }
    let (data, response) = try await session.data(for: request)
    guard let http = response as? HTTPURLResponse else { return data }
    switch http.statusCode {
    case 304:
      return nil
    case 200..<300:
      etag = http.value(forHTTPHeaderField: "ETag")
      return data
    default:
      throw PlatformError.retryable("config HTTP \(http.statusCode)")
    }
  }

  public nonisolated func asPlugin() -> Plugin { Plugin(name: "static-config", config: self) }
}

/// A manifest shipped inside the app, for offline-first apps, previews and tests.
public struct BundledConfig: ConfigSource, PlatformPlugin {
  public let data: Data

  public init(data: Data) { self.data = data }

  /// Reads `name.json` from a bundle. A missing file loads nothing.
  public init(resource name: String, bundle: Bundle = .main) {
    let url = bundle.url(forResource: name, withExtension: "json")
    data = url.flatMap { try? Data(contentsOf: $0) } ?? Data()
  }

  public func load(info: AppInfo) async throws -> Data? { data.isEmpty ? nil : data }

  public func asPlugin() -> Plugin { Plugin(name: "bundled-config", config: self) }
}
