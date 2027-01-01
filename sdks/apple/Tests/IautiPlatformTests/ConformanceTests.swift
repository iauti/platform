import Foundation
import Testing

@testable import IautiPlatform

/// Runs every case in spec/conformance against the Swift implementation. Reads the JSON in place
/// (no resource copying) relative to this file.
enum Conformance {
  static let directory = URL(fileURLWithPath: #filePath)
    .deletingLastPathComponent()  // IautiPlatformTests
    .deletingLastPathComponent()  // Tests
    .deletingLastPathComponent()  // apple
    .deletingLastPathComponent()  // sdks
    .deletingLastPathComponent()  // repo root
    .appendingPathComponent("spec/conformance")

  static func load(_ name: String) -> JSONValue {
    let url = directory.appendingPathComponent(name)
    guard let data = try? Data(contentsOf: url), let value = JSONValue.parse(data) else {
      fatalError("cannot read \(url.path)")
    }
    return value
  }

  static func cases(_ name: String, _ key: String = "cases") -> [Case] {
    (load(name)[key]?.arrayValue ?? []).enumerated().map { Case(index: $0.offset, value: $0.element) }
  }

  struct Case: Sendable, CustomTestStringConvertible {
    let index: Int
    let value: JSONValue
    subscript(key: String) -> JSONValue? { value[key] }
    var testDescription: String { value["name"]?.stringValue ?? "#\(index)" }
  }

  static func context(_ v: JSONValue?) -> EvalContext {
    let v = v ?? .object([])
    return EvalContext(
      platform: v["platform"]?.stringValue ?? "",
      version: v["version"]?.stringValue ?? "",
      build: v["build"]?.numberValue.map { Int($0) },
      osVersion: v["osVersion"]?.stringValue,
      region: v["region"]?.stringValue,
      locale: v["locale"]?.stringValue,
      installSource: v["installSource"]?.stringValue,
      installId: v["installId"]?.stringValue,
      installHash: v["installHash"]?.stringValue,
      now: v["now"]?.stringValue.flatMap(parseISODate) ?? Date(timeIntervalSince1970: 0))
  }

  static func facts(_ v: JSONValue?) -> Facts {
    var out: Facts = [:]
    for (key, value) in v?.objectValue ?? [] { out[key] = FactValue(json: value) }
    return out
  }

  static func manifest(_ v: JSONValue?) -> Manifest? { v.flatMap(Manifest.parse) }

  static func presenceApp(_ v: JSONValue) -> PresenceSnapshot.App {
    PresenceSnapshot.App(
      id: v["id"]!.stringValue!, platform: v["platform"]!.stringValue!, version: v["version"]!.stringValue!,
      build: v["build"]?.numberValue.map { Int($0) }, osVersion: v["osVersion"]?.stringValue,
      locale: v["locale"]?.stringValue, region: v["region"]?.stringValue,
      installSource: v["installSource"]?.stringValue)
  }

  static func presenceUpdate(_ v: JSONValue?) -> PresenceSnapshot.Update? {
    guard let v, v != .null else { return nil }
    return .init(outcome: v["outcome"]!.stringValue!, ruleId: v["ruleId"]?.stringValue, target: v["target"]?.stringValue)
  }

  static func identity(_ v: JSONValue?) -> Identity? {
    guard let v, v != .null else { return nil }
    var traits: [String: JSONValue]?
    if let t = v["traits"]?.objectValue { traits = Dictionary(t.map { ($0.key, $0.value) }, uniquingKeysWith: { $1 }) }
    return Identity(
      userId: v["userId"]?.stringValue, traits: traits, pushToken: v["pushToken"]?.stringValue,
      pushTokenType: v["pushTokenType"]?.stringValue.flatMap(PushTokenType.init(rawValue:)))
  }

  /// Objects with sorted keys and ISO dates as instants, so field order and fractional seconds
  /// do not matter.
  static func normalized(_ v: JSONValue) -> JSONValue {
    switch v {
    case .object(let entries):
      return .object(
        entries.sorted { $0.key < $1.key }.map { entry in
          if entry.key == "at" || entry.key == "firstSeenAt", let s = entry.value.stringValue, let d = parseISODate(s) {
            return (entry.key, .number(d.timeIntervalSince1970))
          }
          return (entry.key, normalized(entry.value))
        })
    case .array(let items): return .array(items.map(normalized))
    default: return v
    }
  }
}

@Suite("conformance")
struct ConformanceTests {
  @Test("versions", arguments: Conformance.cases("versions.json"))
  func versions(_ c: Conformance.Case) {
    let a = c["a"]!.stringValue!, b = c["b"]!.stringValue!
    #expect(compareVersions(a, b) == Int(c["cmp"]!.numberValue!), "\(a) vs \(b)")
  }

  @Test("fnv1a32", arguments: Conformance.cases("hash.json", "fnv1a32"))
  func fnv(_ c: Conformance.Case) {
    let input = c["input"]!.stringValue!
    #expect(fnv1a32(input) == UInt32(c["fnv1a32"]!.numberValue!))
    let parts = input.split(separator: ":", maxSplits: 1, omittingEmptySubsequences: false)
    if parts.count == 2, let bucket = c["bucket"]?.numberValue {
      #expect(rolloutBucket(String(parts[0]), String(parts[1])) == Int(bucket))
    }
  }

  @Test("sha256", arguments: Conformance.cases("hash.json", "sha256"))
  func sha(_ c: Conformance.Case) {
    #expect(sha256Hex(c["input"]!.stringValue!) == c["sha256"]!.stringValue!)
  }

  @Test("manifest", arguments: Conformance.cases("manifest.json"))
  func manifest(_ c: Conformance.Case) {
    let m = Manifest.parse(c["input"]!)
    if c["expect"] == .null {
      #expect(m == nil)
    } else {
      #expect(m?.rules.count == Int(c["expect"]!["rules"]!.numberValue!))
      #expect(m?.notices.count == Int(c["expect"]!["notices"]!.numberValue!))
      if let moments = c["expect"]!["moments"]?.numberValue {
        #expect((m?.review?.moments ?? []).count == Int(moments))
      }
    }
  }

  @Test("update", arguments: Conformance.cases("update.json"))
  func update(_ c: Conformance.Case) {
    let result = evaluateUpdate(
      Conformance.manifest(c["manifest"]), Conformance.context(c["context"]),
      facts: Conformance.facts(c["facts"]), storeVersion: c["storeVersion"]?.stringValue)
    for (key, expected) in c["expect"]!.objectValue! {
      let actual: String? =
        switch key {
        case "outcome": result.outcome.rawValue
        case "reason": result.reason.rawValue
        case "ruleId": result.ruleId
        case "target": result.target
        case "storeUrl": result.storeUrl
        case "url": result.url
        case "format": result.format?.rawValue
        case "image": result.image
        default: "<unknown key \(key)>"
        }
      #expect(actual == expected.stringValue, "\(key)")
    }
  }

  @Test("prompt", arguments: Conformance.cases("prompt.json"))
  func prompt(_ c: Conformance.Case) {
    let result = evaluateUpdate(Conformance.manifest(c["manifest"]), Conformance.context(c["context"]))
    #expect(result.outcome.rawValue == c["expect"]?["outcome"]?.stringValue)
    #expect(updatePromptKey(result) == c["expect"]?["promptKey"]?.stringValue)
  }

  @Test("notices", arguments: Conformance.cases("notices.json"))
  func notices(_ c: Conformance.Case) {
    let dismissed = Set((c["dismissed"]?.arrayValue ?? []).compactMap(\.stringValue))
    let ids = evaluateNotices(
      Conformance.manifest(c["manifest"]), Conformance.context(c["context"]),
      facts: Conformance.facts(c["facts"]), dismissed: dismissed
    ).map(\.id)
    #expect(ids == (c["expect"]!.arrayValue ?? []).compactMap(\.stringValue))
  }

  @Test("review", arguments: Conformance.cases("review.json"))
  func review(_ c: Conformance.Case) {
    let h = c["history"]!
    let history = ReviewHistory(
      sessions: Int(h["sessions"]?.numberValue ?? 0),
      firstSeenAt: h["firstSeenAt"]?.stringValue.flatMap(parseISODate) ?? Date(timeIntervalSince1970: 0),
      prompts: (h["prompts"]?.arrayValue ?? []).map {
        ReviewPrompt(
          at: $0["at"]?.stringValue.flatMap(parseISODate) ?? Date(timeIntervalSince1970: 0),
          version: $0["version"]?.stringValue ?? "")
      })
    let decision = evaluateReview(
      Conformance.manifest(c["manifest"]), Conformance.context(c["context"]),
      facts: Conformance.facts(c["facts"]), moment: c["moment"]!.stringValue!, history: history)
    #expect(decision.show == c["expect"]!["show"]!.boolValue!)
    #expect(decision.reason.rawValue == c["expect"]!["reason"]!.stringValue!)
  }

  @Test("feedback config", arguments: Conformance.cases("feedback.json"))
  func feedback(_ c: Conformance.Case) {
    let config = resolveFeedbackConfig(Conformance.manifest(c["manifest"]), Conformance.context(c["context"]))
    for (key, expected) in c["expect"]!.objectValue! {
      switch key {
      case "enabled": #expect(config.enabled == expected.boolValue)
      case "shake": #expect(config.shake == expected.boolValue)
      case "onError": #expect(config.onError == expected.boolValue)
      case "screenshot": #expect(config.screenshot == expected.boolValue)
      case "email": #expect(config.email.rawValue == expected.stringValue)
      case "kinds": #expect(config.kinds.map(\.rawValue) == expected.arrayValue?.compactMap(\.stringValue))
      case "maxLength": #expect(Double(config.maxLength) == expected.numberValue)
      case "triggers":
        for (name, want) in expected.objectValue ?? [] {
          let t = config.trigger(FeedbackTrigger(rawValue: name)!)
          #expect(t.action.rawValue == want["action"]?.stringValue, "\(c) \(name) action")
          #expect(t.screenshot.rawValue == want["screenshot"]?.stringValue, "\(c) \(name) screenshot")
          #expect(t.kind?.rawValue == want["kind"]?.stringValue, "\(c) \(name) kind")
          #expect(t.userCanDisable == want["userCanDisable"]?.boolValue, "\(c) \(name) userCanDisable")
        }
      default: Issue.record("unknown key \(key)")
      }
    }
  }

  @Test("text", arguments: Conformance.cases("text.json"))
  func text(_ c: Conformance.Case) {
    let text = ManifestReader.text(c["text"]!)
    #expect(pickText(text, locale: c["locale"]?.stringValue)?.title == c["expect"]?.stringValue)
  }

  @Test("markdown", arguments: Conformance.cases("markdown.json"))
  func markdown(_ c: Conformance.Case) {
    func inline(_ v: JSONValue) -> TextInline {
      if let s = v.stringValue { return .text(s) }
      if let b = v["b"]?.arrayValue { return .bold(b.map(inline)) }
      if let i = v["i"]?.arrayValue { return .italic(i.map(inline)) }
      return .link(v["a"]!.stringValue!, v["c"]!.arrayValue!.map(inline))
    }
    let expected: [TextBlock] = c["expect"]!.arrayValue!.map { b in
      if let p = b["p"]?.arrayValue { return .paragraph(p.map(inline)) }
      if let ul = b["ul"]?.arrayValue { return .bullets(ul.map { $0.arrayValue!.map(inline) }) }
      return .numbered(b["ol"]!.arrayValue!.map { $0.arrayValue!.map(inline) }, start: Int(b["start"]!.numberValue!))
    }
    #expect(parseText(c["input"]!.stringValue!) == expected)
  }

  @Test func formattedTextReadsAsPlainText() {
    #expect(textToPlain(parseText("**Hi** [there](https://x.y)\n\n- a\n- b\n\n2. c")) == "Hi there\n\n• a\n• b\n\n2. c")
  }

  @Test("presence snapshot", arguments: Conformance.cases("presence.json", "snapshot"))
  func presenceSnapshot(_ c: Conformance.Case) throws {
    let i = c["input"]!
    let snapshot = PresenceSnapshot(
      installId: i["installId"]!.stringValue!,
      app: Conformance.presenceApp(i["app"]!),
      sessions: Int(i["sessions"]!.numberValue!),
      firstSeenAt: parseISODate(i["firstSeenAt"]!.stringValue!)!,
      update: Conformance.presenceUpdate(i["update"]),
      identity: Conformance.identity(i["identity"]),
      at: parseISODate(i["now"]!.stringValue!)!)
    let produced = try #require(JSONValue.parse(try snapshot.jsonData()))
    #expect(Conformance.normalized(produced) == Conformance.normalized(c["expect"]!))
  }

  @Test("presence due", arguments: Conformance.cases("presence.json", "due"))
  func presenceDue(_ c: Conformance.Case) {
    func key(_ v: JSONValue) -> String {
      presenceKey(app: Conformance.presenceApp(v["app"]!), update: Conformance.presenceUpdate(v["update"]), identity: Conformance.identity(v["identity"]))
    }
    let now = Date(timeIntervalSince1970: 1_800_000_000)
    let previous = c["previous"].flatMap { $0 == .null ? nil : $0 }
    let due = checkInDue(
      lastKey: previous.map(key), lastAt: previous.map { _ in now - c["elapsedSeconds"]!.numberValue! },
      key: key(c["current"]!), now: now, interval: c["intervalSeconds"]!.numberValue!, force: c["force"]!.boolValue!)
    #expect(due == c["expect"]!.boolValue!)
  }

  @Test("push notification", arguments: Conformance.cases("push.json", "notification"))
  func pushNotification(_ c: Conformance.Case) {
    let e = c["expect"]!
    let expected: UpdateNotification? =
      e == .null ? nil : UpdateNotification(target: e["target"]?.stringValue, storeUrl: e["storeUrl"]?.stringValue)
    #expect(UpdateNotification.parse(c["payload"]!) == expected)
  }

  @Test func everyFileIsCovered() throws {
    let files = try FileManager.default.contentsOfDirectory(atPath: Conformance.directory.path)
      .filter { $0.hasSuffix(".json") }.sorted()
    #expect(
      files == [
        "feedback-prompt.json", "feedback.json", "hash.json", "manifest.json", "markdown.json", "notices.json", "presence.json", "prompt.json", "push.json",
        "review.json",
        "text.json",
        "update.json", "versions.json",
      ])
  }
}
