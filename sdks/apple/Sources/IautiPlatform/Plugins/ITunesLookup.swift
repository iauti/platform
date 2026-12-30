import Foundation

/// Reads the live App Store version from the public iTunes lookup API, so the SDK never asks
/// for an update the store does not serve yet. Sends only the bundle id and country. Also gives
/// the update prompt the app's store page when the manifest has no `storeUrl`.
public struct ITunesLookup: StoreListingSource, PlatformPlugin {
  public let bundleId: String?
  public let country: String?
  private let session: URLSession

  /// - Parameters:
  ///   - bundleId: defaults to the app's own bundle id.
  ///   - country: two-letter store front (`at`); defaults to the US store.
  public init(bundleId: String? = nil, country: String? = nil, session: URLSession = .shared) {
    self.bundleId = bundleId
    self.country = country
    self.session = session
  }

  public func listing(info: AppInfo) async throws -> StoreListing? {
    guard let id = bundleId ?? info.bundleId else { return nil }
    var components = URLComponents(string: "https://itunes.apple.com/lookup")!
    var items = [URLQueryItem(name: "bundleId", value: id)]
    if let country { items.append(URLQueryItem(name: "country", value: country.lowercased())) }
    components.queryItems = items
    var request = URLRequest(url: components.url!, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 10)
    request.setValue("application/json", forHTTPHeaderField: "Accept")
    let (data, response) = try await session.data(for: request)
    if let http = response as? HTTPURLResponse, !(200..<300).contains(http.statusCode) {
      throw PlatformError.retryable("lookup HTTP \(http.statusCode)")
    }
    return Self.parse(data)
  }

  /// The first result of a lookup reply, or nil when the store does not know the app.
  static func parse(_ data: Data) -> StoreListing? {
    guard let first = JSONValue.parse(data)?["results"]?.arrayValue?.first, first.isObject else { return nil }
    var trackId = first["trackId"]?.stringValue
    if trackId == nil, let n = first["trackId"]?.numberValue, n > 0, n == n.rounded() {
      trackId = String(Int64(n))
    }
    return StoreListing(
      version: first["version"]?.stringValue, appStoreId: trackId, url: first["trackViewUrl"]?.stringValue)
  }

  public func asPlugin() -> Plugin { Plugin(name: "itunes-lookup", storeVersion: self) }
}
