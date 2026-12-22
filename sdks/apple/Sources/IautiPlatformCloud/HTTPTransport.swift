import Foundation

#if SWIFT_PACKAGE
  import IautiPlatform
#endif

/// Sends one HTTP request. `PlatformCloud` uses `URLSessionTransport`; tests pass a fake.
public protocol HTTPTransport: Sendable {
  func send(_ request: URLRequest) async throws -> (Data, HTTPURLResponse)
}

/// `URLSession` without its HTTP cache: `PlatformCloud` revalidates the manifest with its own
/// ETag, so a stored response is never served without asking (the API allows 5 s of reuse).
public struct URLSessionTransport: HTTPTransport {
  public let session: URLSession

  public init(session: URLSession? = nil) {
    self.session = session ?? Self.makeSession()
  }

  static func makeSession() -> URLSession {
    let configuration = URLSessionConfiguration.ephemeral
    configuration.urlCache = nil
    configuration.requestCachePolicy = .reloadIgnoringLocalCacheData
    configuration.timeoutIntervalForRequest = 30
    configuration.waitsForConnectivity = false
    return URLSession(configuration: configuration)
  }

  public func send(_ request: URLRequest) async throws -> (Data, HTTPURLResponse) {
    let (data, response) = try await session.data(for: request)
    guard let http = response as? HTTPURLResponse else {
      throw PlatformError.retryable("not an HTTP response")
    }
    return (data, http)
  }
}
