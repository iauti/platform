import Foundation
import Testing

@testable import IautiPlatform
@testable import IautiPlatformSentry

@Suite("sentry prompt on error")
@MainActor
struct SentryPromptTests {
  @Test func sentryErrorsRaiseALinkedPrompt() async {
    let errors = SentryErrors()
    let (ops, sink, _) = promptClient(feedback: #"{"onError":true}"#, clock: TestClock())
    ops.use(SentryPlugin(setTag: { _, _ in }, lastEventId: { "last" }, promptOnError: errors))
    errors.forward(eventId: "early", exceptionType: "NSRangeException")  // not listening yet: ignored
    await ops.start()
    errors.forward(eventId: "evt-1", exceptionType: nil, isError: false)  // an info message
    errors.forward(eventId: "tx", exceptionType: nil, type: "transaction")
    await settle()
    #expect(ops.feedback.prompt == nil)
    errors.forward(eventId: "9f3c2a1b", exceptionType: "NSInvalidArgumentException")
    await settle { ops.feedback.prompt != nil }
    #expect(ops.feedback.prompt?.errorName == "NSInvalidArgumentException")
    #expect(ops.feedback.prompt?.source == "sentry")
    let preview = await ops.feedback.preview(FeedbackDraft(message: "x"))
    #expect(preview.context["sentry.event"] == "9f3c2a1b")  // the prompt's event wins over lastEventId
    _ = await ops.feedback.submit(FeedbackDraft(message: "x"))
    #expect(sink.received.first?.context["error.source"] == "sentry")
  }

  @Test func sentryErrorsAreIgnoredWhileOnErrorIsOff() async {
    let errors = SentryErrors()
    let (ops, _, _) = promptClient(feedback: "{}", clock: TestClock())
    ops.use(SentryPlugin(setTag: { _, _ in }, lastEventId: { nil }, promptOnError: errors))
    await ops.start()
    errors.forward(eventId: "evt", exceptionType: "NSRangeException")
    await settle()
    #expect(ops.feedback.prompt == nil)
  }

  @Test func capturedErrorFilter() {
    #expect(SentryErrors.capturedError(eventId: "e", exceptionType: "X", isError: false, type: nil) == CapturedError(errorName: "X", eventId: "e"))
    #expect(SentryErrors.capturedError(eventId: "e", exceptionType: nil, isError: true, type: nil) == CapturedError(eventId: "e"))
    #expect(SentryErrors.capturedError(eventId: "e", exceptionType: nil, isError: false, type: nil) == nil)
    #expect(SentryErrors.capturedError(eventId: "e", exceptionType: "X", isError: true, type: "feedback") == nil)
  }
}
