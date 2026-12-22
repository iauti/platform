import Foundation

/// POSTs each report as spec §11 JSON to your endpoint.
///
/// Sends `Idempotency-Key: <report id>`; the queue may deliver a report twice, so the endpoint
/// should ignore repeats. 2xx is success (an optional `{"threadToken": "…"}` body is read),
/// 408, 429 and 5xx are retried, other statuses give up.
public struct WebhookSink: FeedbackSink, PlatformPlugin {
  public let name: String
  public let acceptsAttachments: Bool
  public let url: URL
  public let headers: [String: String]
  private let session: URLSession

  public init(
    url: URL, headers: [String: String] = [:], name: String = "webhook", acceptsAttachments: Bool = true,
    session: URLSession = .shared
  ) {
    self.url = url
    self.headers = headers
    self.name = name
    self.acceptsAttachments = acceptsAttachments
    self.session = session
  }

  public func submit(_ report: FeedbackReport) async throws -> SinkResult {
    var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 30)
    request.httpMethod = "POST"
    request.setValue("application/json", forHTTPHeaderField: "Content-Type")
    request.setValue(report.id, forHTTPHeaderField: "Idempotency-Key")
    for (key, value) in headers { request.setValue(value, forHTTPHeaderField: key) }
    request.httpBody = try report.jsonData()

    let (data, response) = try await session.data(for: request)
    let status = (response as? HTTPURLResponse)?.statusCode ?? 200
    switch status {
    case 200..<300:
      let token = JSONValue.parse(data)?["threadToken"]?.stringValue
      return SinkResult(threadToken: token)
    case 408, 429, 500...:
      throw PlatformError.retryable("webhook HTTP \(status)")
    default:
      throw PlatformError.permanent("webhook HTTP \(status)")
    }
  }

  public func asPlugin() -> Plugin { Plugin(name: name, feedbackSinks: [self]) }
}
