import Foundation

/// Reads the live App Store version from the public iTunes lookup API, so the SDK never asks
/// for an update the store does not serve yet. Sends only the bundle id and country.
public struct ITunesLookup: StoreVersionSource, PlatformPlugin {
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

  public func latestVersion(info: AppInfo) async throws -> String? {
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
    return JSONValue.parse(data)?["results"]?.arrayValue?.first?["version"]?.stringValue
  }

  public func asPlugin() -> Plugin { Plugin(name: "itunes-lookup", storeVersion: self) }
}
