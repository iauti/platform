#if SWIFT_PACKAGE
  import AppOps
#endif

/// Connects AppOps to Sentry without depending on sentry-cocoa. You pass three closures that
/// call your Sentry SDK; see docs/ios.md for the glue.
///
/// - Tags every event with `appops.rule`, `appops.outcome` and `appops.manifest`.
/// - Adds `sentry.event` (the last event id) to the feedback report context, so the user sees it.
/// - With `captureFeedback`, mirrors each report to Sentry User Feedback as a secondary sink.
public struct SentryPlugin: AppOpsPlugin {
  public let setTag: @Sendable (String, String) -> Void
  public let lastEventId: @Sendable () -> String?
  /// `(message, email, context)`.
  public let captureFeedback: (@Sendable (String, String?, [String: String]) -> Void)?

  public init(
    setTag: @escaping @Sendable (String, String) -> Void,
    lastEventId: @escaping @Sendable () -> String?,
    captureFeedback: (@Sendable (String, String?, [String: String]) -> Void)? = nil
  ) {
    self.setTag = setTag
    self.lastEventId = lastEventId
    self.captureFeedback = captureFeedback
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
          setTag("appops.manifest", event.manifestVersion.map(String.init) ?? "none")
        },
        onUpdateOutcome: { result in
          setTag("appops.outcome", result.outcome.rawValue)
          setTag("appops.rule", result.ruleId ?? "none")
        }))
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
    context["appops.report"] = report.id
    context["appops.kind"] = report.kind.rawValue
    capture(report.message, report.email, context)
    return SinkResult()
  }
}
