import Foundation

#if SWIFT_PACKAGE
  import IautiPlatform
#endif

/// Connects IAUTI Platform to Sentry without depending on sentry-cocoa. You pass three closures that
/// call your Sentry SDK; see docs/ios.md for the glue.
///
/// - Tags every event with `platform.rule`, `platform.outcome` and `platform.manifest`.
/// - Adds `sentry.event` (the last event id) to the feedback report context, so the user sees it.
/// - With `captureFeedback`, mirrors each report to Sentry User Feedback as a secondary sink.
/// - With `promptOnError`, every error Sentry captures may raise a feedback prompt (manifest
///   `feedback.onError`), and the report links to that event.
public struct SentryPlugin: PlatformPlugin {
  public let setTag: @Sendable (String, String) -> Void
  public let lastEventId: @Sendable () -> String?
  /// `(message, email, context)`.
  public let captureFeedback: (@Sendable (String, String?, [String: String]) -> Void)?
  /// Captured errors from Sentry's `beforeSend`; see `SentryErrors`.
  public let promptOnError: SentryErrors?

  public init(
    setTag: @escaping @Sendable (String, String) -> Void,
    lastEventId: @escaping @Sendable () -> String?,
    captureFeedback: (@Sendable (String, String?, [String: String]) -> Void)? = nil,
    promptOnError: SentryErrors? = nil
  ) {
    self.setTag = setTag
    self.lastEventId = lastEventId
    self.captureFeedback = captureFeedback
    self.promptOnError = promptOnError
  }

  public func asPlugin() -> Plugin {
    let setTag = self.setTag
    let lastEventId = self.lastEventId
    return Plugin(
      name: "sentry",
      feedbackSinks: captureFeedback.map { [SentryFeedbackSink(capture: $0)] } ?? [],
      reportContext: [
        {
          guard let id = lastEventId(), !id.isEmpty else { return [:] }
          return ["sentry.event": id]
        }
      ],
      hooks: Hooks(
        onConfig: { event in
          setTag("platform.manifest", event.manifestVersion.map(String.init) ?? "none")
        },
        onUpdateOutcome: { result in
          setTag("platform.outcome", result.outcome.rawValue)
          setTag("platform.rule", result.ruleId ?? "none")
        }),
      errorSource: promptOnError)
  }
}

/// Sentry's captured errors as an `ErrorSource`, for `SentryPlugin(promptOnError:)`. Call
/// `forward` from sentry-cocoa's `beforeSend` and return the event unchanged:
///
/// ```swift
/// let sentryErrors = SentryErrors()
/// SentrySDK.start { options in
///   options.beforeSend = { event in
///     sentryErrors.forward(
///       eventId: event.eventId.sentryIdString, exceptionType: event.exceptions?.last?.type,
///       isError: event.level == .error || event.level == .fatal, type: event.type)
///     return event
///   }
/// }
/// ```
///
/// Only the exception's type and the event id are passed on, never the message. The prompt is
/// raised on the main actor after `forward` returns, so Sentry's pipeline is never delayed.
public final class SentryErrors: ErrorSource, @unchecked Sendable {
  public let name = "sentry"
  private let lock = NSLock()
  private var listeners: [UUID: @MainActor (CapturedError) -> Void] = [:]

  public init() {}

  /// Safe from any thread. Ignores transactions and feedback (`type` set) and events that are
  /// neither an exception nor an error-level message.
  /// - Parameters:
  ///   - exceptionType: the thrown type; Sentry lists chained exceptions innermost first, so pass
  ///     the last one.
  public func forward(eventId: String?, exceptionType: String?, isError: Bool = true, type: String? = nil) {
    guard let error = Self.capturedError(eventId: eventId, exceptionType: exceptionType, isError: isError, type: type)
    else { return }
    let current = lock.withLock { Array(listeners.values) }
    guard !current.isEmpty else { return }
    Task { @MainActor in current.forEach { $0(error) } }
  }

  /// What `forward` passes on, or nil when the event is not an error.
  public static func capturedError(eventId: String?, exceptionType: String?, isError: Bool, type: String?) -> CapturedError? {
    if let type, !type.isEmpty, type != "event" { return nil }
    guard exceptionType != nil || isError else { return nil }
    return CapturedError(errorName: exceptionType, eventId: eventId.flatMap { $0.isEmpty ? nil : $0 })
  }

  @MainActor
  public func onError(_ listener: @escaping @MainActor (CapturedError) -> Void) -> PlatformSubscription {
    let id = UUID()
    lock.withLock { listeners[id] = listener }
    return PlatformSubscription { [weak self] in
      guard let self else { return }
      self.lock.withLock { self.listeners[id] = nil }
    }
  }
}

/// Mirrors reports to Sentry User Feedback. Attachments stay out.
public struct SentryFeedbackSink: FeedbackSink {
  public let name = "sentry"
  public let acceptsAttachments = false
  let capture: @Sendable (String, String?, [String: String]) -> Void

  public init(capture: @escaping @Sendable (String, String?, [String: String]) -> Void) {
    self.capture = capture
  }

  public func submit(_ report: FeedbackReport) async throws -> SinkResult {
    var context = report.context
    context["platform.report"] = report.id
    context["platform.kind"] = report.kind.rawValue
    capture(report.message, report.email, context)
    return SinkResult()
  }
}
