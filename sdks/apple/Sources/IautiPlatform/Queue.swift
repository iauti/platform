import Foundation

/// One report waiting in the offline queue, with one delivery per sink (primary first).
struct QueuedReport: Codable, Sendable {
  var report: FeedbackReport
  var deliveries: [Delivery]

  var primary: Delivery? { deliveries.first }
  var isFinished: Bool { deliveries.allSatisfy { $0.state != .pending } }
}

struct Delivery: Codable, Sendable {
  enum State: String, Codable, Sendable { case pending, sent, failed }
  var sink: String
  var state: State = .pending
  var attempts = 0
  /// Seconds since 1970; 0 means "now".
  var nextAttemptAt: Double = 0
  var threadToken: String?
}

enum RetryPolicy {
  static let primaryMaxAttempts = 8
  static let mirrorMaxAttempts = 3

  /// 30 s, 1 min, 2 min, … capped at 6 h.
  static func backoff(afterAttempt attempts: Int) -> TimeInterval {
    min(30 * pow(2, Double(max(0, attempts - 1))), 6 * 3600)
  }

  static func isRetryable(_ error: Error) -> Bool {
    switch error {
    case PlatformError.permanent: false
    case PlatformError.retryable, PlatformError.timeout: true
    case is URLError: true
    case is CancellationError: true
    default: true
    }
  }
}
