#if SWIFT_PACKAGE
  import IautiPlatform
#endif

/// Connects IAUTI Platform to Sentry without depending on sentry-cocoa. You pass three closures that
/// call your Sentry SDK; see docs/ios.md for the glue.
///
/// - Tags every event with `platform.rule`, `platform.outcome` and `platform.manifest`.
/// - Adds `sentry.event` (the last event id) to the feedback report context, so the user sees it.
/// - With `captureFeedback`, mirrors each report to Sentry User Feedback as a secondary sink.
public struct SentryPlugin: PlatformPlugin {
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
          setTag("platform.manifest", event.manifestVersion.map(String.init) ?? "none")
        },
        onUpdateOutcome: { result in
          setTag("platform.outcome", result.outcome.rawValue)
          setTag("platform.rule", result.ruleId ?? "none")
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
    context["platform.report"] = report.id
    context["platform.kind"] = report.kind.rawValue
    capture(report.message, report.email, context)
    return SinkResult()
  }
}
