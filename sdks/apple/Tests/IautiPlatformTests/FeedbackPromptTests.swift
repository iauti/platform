import Foundation
import Testing

@testable import IautiPlatform

/// A shake source the test fires by hand.
@MainActor
final class FakeShake: ShakeSource, PlatformPlugin, @unchecked Sendable {
  private var listeners: [UUID: @MainActor () -> Void] = [:]
  var listening: Int { listeners.count }

  nonisolated func asPlugin() -> Plugin { Plugin(name: "fake-shake", shake: self) }

  func onShake(_ listener: @escaping @MainActor () -> Void) -> PlatformSubscription {
    let id = UUID()
    listeners[id] = listener
    return PlatformSubscription { [weak self] in Task { @MainActor in self?.listeners[id] = nil } }
  }

  func fire() { listeners.values.forEach { $0() } }
}

/// Lets `PlatformSubscription` cancellations and main-actor hops run.
@MainActor
func settle(until done: () -> Bool = { false }) async {
  for _ in 0..<50 {
    if done() { return }
    await Task.yield()
    try? await Task.sleep(nanoseconds: 1_000_000)
  }
}

@MainActor
func promptClient(
  feedback: String, clock: TestClock, cooldown: TimeInterval = IautiPlatform.defaultErrorPromptCooldown
) -> (IautiPlatform, ScriptedSink, FakeShake) {
  let sink = ScriptedSink(name: "primary")
  let shake = FakeShake()
  let ops = IautiPlatform(app: "test", info: testInfo, now: { clock.now }, errorPromptCooldown: cooldown)
    .use(MemoryStorage())
    .use(sink)
    .use(shake)
    .use(BundledConfig(data: Data(#"{"schemaVersion":1,"feedback":\#(feedback)}"#.utf8)))
  return (ops, sink, shake)
}

private func jsonText(_ value: JSONValue?) -> String {
  guard let value, let data = try? JSONEncoder().encode(value) else { return "{}" }
  return String(decoding: data, as: UTF8.self)
}

@Suite("feedback prompt conformance")
@MainActor
struct FeedbackPromptConformance {
  static let start = parseISODate("2026-12-22T10:00:00Z")!

  /// Runs one case of spec/conformance/feedback-prompt.json.
  func run(_ c: JSONValue) async {
    let clock = TestClock(Self.start)
    let cooldown = c["cooldownMs"]?.numberValue.map { $0 / 1000 } ?? IautiPlatform.defaultErrorPromptCooldown
    let (ops, sink, shake) = promptClient(feedback: jsonText(c["feedback"]), clock: clock, cooldown: cooldown)
    let watch = ops.feedback.onPrompt { _ in }
    defer { watch.cancel() }
    for step in c["steps"]?.arrayValue ?? [] {
      let label = "\(c["name"]?.stringValue ?? "") \(step["do"]?.stringValue ?? "")"
      switch step["do"]?.stringValue {
      case "start": await ops.start()
      case "advance": clock.advance((step["ms"]?.numberValue ?? 0) / 1000)
      case "error":
        let raised = ops.feedback.reportError(
          name: step["name"]?.stringValue, eventId: step["eventId"]?.stringValue, source: step["source"]?.stringValue)
        #expect(raised == step["expect"]?.boolValue, "\(label)")
      case "shake": shake.fire()
      case "dismiss": ops.feedback.dismissPrompt()
      case "submit":
        let before = sink.received.count
        let result = await ops.feedback.submit(FeedbackDraft(message: step["message"]?.stringValue ?? ""))
        if step["invalid"]?.boolValue == true {
          if case .invalid = result {} else { Issue.record("\(label): expected invalid, got \(result)") }
        } else {
          if case .sent = result {} else { Issue.record("\(label): expected sent, got \(result)") }
          let expected = Dictionary(
            uniqueKeysWithValues: (step["context"]?.objectValue ?? []).map { ($0.key, $0.value.stringValue ?? "") })
          #expect(sink.received.count == before + 1, "\(label)")
          #expect(sink.received.last?.context == expected, "\(label)")
        }
      default: Issue.record("unknown step \(label)")
      }
      if let want = step["prompt"] {
        let prompt = ops.feedback.prompt
        if want == .null {
          #expect(prompt == nil, "\(label)")
        } else {
          #expect(prompt?.trigger.rawValue == want["trigger"]?.stringValue, "\(label)")
          #expect(prompt?.errorName == want["errorName"]?.stringValue, "\(label)")
          #expect(prompt?.eventId == want["eventId"]?.stringValue, "\(label)")
          #expect(prompt?.source == want["source"]?.stringValue, "\(label)")
        }
      }
    }
  }

  @Test("cases", arguments: Conformance.cases("feedback-prompt.json"))
  func cases(_ c: Conformance.Case) async { await run(c.value) }

  @Test("error names", arguments: Conformance.cases("feedback-prompt.json", "names"))
  func names(_ c: Conformance.Case) {
    #expect(PromptFilter.errorName(c["input"]?.stringValue) == c["expect"]?.stringValue)
  }

  @Test("event ids and sources", arguments: Conformance.cases("feedback-prompt.json", "tokens"))
  func tokens(_ c: Conformance.Case) {
    #expect(PromptFilter.token(c["input"]?.stringValue) == c["expect"]?.stringValue)
  }
}

private struct LeakyError: Error, CustomStringConvertible {
  let secret: String
  var description: String { "token \(secret)" }
}

@Suite("feedback prompt")
@MainActor
struct FeedbackPromptTests {
  @Test func reportErrorKeepsTheTypeAndNeverTheMessage() async throws {
    let clock = TestClock()
    let hooks = Recorder<FeedbackPrompt>()
    let (ops, sink, _) = promptClient(feedback: #"{"onError":true}"#, clock: clock)
    ops.use(Plugin(name: "spy", hooks: Hooks(onFeedbackPrompt: { hooks.append($0) })))
    await ops.start()
    #expect(ops.feedback.reportError(LeakyError(secret: "sk-123 anna@example.com"), eventId: "evt-9", source: "sync"))
    #expect(ops.feedback.prompt?.errorName == "LeakyError")
    #expect(hooks.all.map(\.trigger) == [.error])
    let preview = await ops.feedback.preview(FeedbackDraft(message: "x"))
    #expect(preview.context == ["trigger": "error", "error.name": "LeakyError", "error.source": "sync", "sentry.event": "evt-9"])
    _ = await ops.feedback.submit(FeedbackDraft(message: "it broke"))
    let sent = String(decoding: try #require(sink.received.first).jsonData(), as: UTF8.self)
    #expect(!sent.contains("sk-123"))
    #expect(!sent.contains("anna@"))
    #expect(ops.feedback.prompt == nil)
  }

  @Test func offOrNotStartedRaisesNothing() async {
    let clock = TestClock()
    let (early, _, _) = promptClient(feedback: #"{"onError":true}"#, clock: clock)
    #expect(!early.feedback.reportError(URLError(.timedOut)))
    let (off, _, _) = promptClient(feedback: "{}", clock: clock)
    await off.start()
    #expect(!off.feedback.reportError(URLError(.timedOut)))
    #expect(off.feedback.prompt == nil)
  }

  @Test func cooldownAndDismiss() async {
    let clock = TestClock()
    let (ops, sink, _) = promptClient(feedback: #"{"onError":true}"#, clock: clock, cooldown: 60)
    await ops.start()
    #expect(ops.feedback.reportError(URLError(.timedOut)))
    ops.feedback.dismissPrompt()
    #expect(ops.feedback.prompt == nil)
    clock.advance(59)
    #expect(!ops.feedback.reportError(URLError(.timedOut)))
    clock.advance(1)
    #expect(ops.feedback.reportError(URLError(.timedOut)))
    ops.feedback.dismissPrompt()
    _ = await ops.feedback.submit(FeedbackDraft(message: "x"))
    #expect(sink.received.first?.context == [:])
  }

  @Test func theShakeSourceListensOnlyWhileThePromptIsWatched() async {
    let clock = TestClock()
    let (ops, sink, shake) = promptClient(feedback: #"{"shake":true}"#, clock: clock)
    await ops.start()
    #expect(shake.listening == 0)
    var seen: [FeedbackPrompt?] = []
    let watch = ops.feedback.onPrompt { seen.append($0) }
    #expect(shake.listening == 1)
    shake.fire()
    #expect(seen.map { $0?.trigger } == [nil, .shake])
    _ = await ops.feedback.submit(FeedbackDraft(message: "shaken"))
    #expect(sink.received.first?.context == ["trigger": "shake"])
    #expect(seen.last == .some(nil))
    watch.cancel()
    await settle { shake.listening == 0 }
    #expect(shake.listening == 0)
  }

  @Test func shakeOffNeverListens() async {
    let (ops, _, shake) = promptClient(feedback: "{}", clock: TestClock())
    await ops.start()
    let watch = ops.feedback.onPrompt { _ in }
    #expect(shake.listening == 0)
    #expect(!ops.feedback.shake())
    watch.cancel()
  }

  @Test func promptsStreamStartsWithTheCurrentPrompt() async {
    let (ops, _, _) = promptClient(feedback: #"{"shake":true}"#, clock: TestClock())
    await ops.start()
    var iterator = ops.feedback.prompts().makeAsyncIterator()
    #expect(await iterator.next() == .some(nil))
    #expect(ops.feedback.shake())
    #expect(await iterator.next()??.trigger == .shake)
  }
}
