import Foundation

/// Update outcomes by severity (spec §6).
public enum Outcome: String, Codable, Sendable, CaseIterable, Comparable {
  case none, notice, recommended, required, block

  public var severity: Int {
    switch self {
    case .none: 0
    case .notice: 1
    case .recommended: 2
    case .required: 3
    case .block: 4
    }
  }

  public static func < (lhs: Outcome, rhs: Outcome) -> Bool { lhs.severity < rhs.severity }
}

/// A fact value: string, number, bool or null (spec §2).
public enum FactValue: Sendable, Hashable, Codable, ExpressibleByStringLiteral,
  ExpressibleByIntegerLiteral, ExpressibleByFloatLiteral, ExpressibleByBooleanLiteral,
  ExpressibleByNilLiteral
{
  case string(String)
  case number(Double)
  case bool(Bool)
  case null

  public init(stringLiteral value: String) { self = .string(value) }
  public init(integerLiteral value: Int) { self = .number(Double(value)) }
  public init(floatLiteral value: Double) { self = .number(value) }
  public init(booleanLiteral value: Bool) { self = .bool(value) }
  public init(nilLiteral: ()) { self = .null }

  init?(json: JSONValue) {
    switch json {
    case .string(let v): self = .string(v)
    case .number(let v): self = .number(v)
    case .bool(let v): self = .bool(v)
    case .null: self = .null
    default: return nil
    }
  }

  public init(from decoder: Decoder) throws {
    let json = try JSONValue(from: decoder)
    guard let value = FactValue(json: json) else {
      throw DecodingError.dataCorrupted(.init(codingPath: decoder.codingPath, debugDescription: "not a fact value"))
    }
    self = value
  }

  public func encode(to encoder: Encoder) throws {
    var c = encoder.singleValueContainer()
    switch self {
    case .string(let v): try c.encode(v)
    case .number(let v): try c.encode(v)
    case .bool(let v): try c.encode(v)
    case .null: try c.encodeNil()
    }
  }
}

public typealias Facts = [String: FactValue]

public struct VersionRange: Sendable, Hashable, Codable {
  public var eq, ne, lt, lte, gt, gte: String?
  public var `in`: [String]?
  public init(
    eq: String? = nil, ne: String? = nil, lt: String? = nil, lte: String? = nil,
    gt: String? = nil, gte: String? = nil, in list: [String]? = nil
  ) {
    self.eq = eq
    self.ne = ne
    self.lt = lt
    self.lte = lte
    self.gt = gt
    self.gte = gte
    self.in = list
  }
}

public struct NumberRange: Sendable, Hashable, Codable {
  public var eq, ne, lt, lte, gt, gte: Double?
  public var `in`: [Double]?
  public init(
    eq: Double? = nil, ne: Double? = nil, lt: Double? = nil, lte: Double? = nil,
    gt: Double? = nil, gte: Double? = nil, in list: [Double]? = nil
  ) {
    self.eq = eq
    self.ne = ne
    self.lt = lt
    self.lte = lte
    self.gt = gt
    self.gte = gte
    self.in = list
  }
}

/// `{ "fact": "plan", "eq" | "ne" | "in" | "lt" | "lte" | "gt" | "gte" | "exists" }`.
/// `eq: .null` (written `"eq": null`) differs from `eq: nil` (key absent).
public struct FactCondition: Sendable, Hashable, Codable {
  public var fact: String
  public var eq, ne: FactValue?
  public var `in`: [FactValue]?
  public var lt, lte, gt, gte: Double?
  public var exists: Bool?
  public init(
    fact: String, eq: FactValue? = nil, ne: FactValue? = nil, in list: [FactValue]? = nil,
    lt: Double? = nil, lte: Double? = nil, gt: Double? = nil, gte: Double? = nil, exists: Bool? = nil
  ) {
    self.fact = fact
    self.eq = eq
    self.ne = ne
    self.in = list
    self.lt = lt
    self.lte = lte
    self.gt = gt
    self.gte = gte
    self.exists = exists
  }
}

public struct TimeWindow: Sendable, Hashable, Codable {
  /// ISO 8601.
  public var from, until: String?
  public init(from: String? = nil, until: String? = nil) {
    self.from = from
    self.until = until
  }
}

/// A `when` block (spec §3). Every key present must match.
public struct Condition: Sendable, Hashable, Codable {
  public var platform: [String]?
  public var version: VersionRange?
  public var os: VersionRange?
  public var build: NumberRange?
  public var installSource: [String]?
  public var region: [String]?
  public var rollout: Double?
  public var installAllowlist: [String]?
  public var window: TimeWindow?
  public var facts: [FactCondition]?
  /// Set when a known key had the wrong shape. The manifest reader drops such entries (spec §1);
  /// a malformed condition that reaches evaluation another way never matches.
  public var malformed = false

  enum CodingKeys: String, CodingKey {
    case platform, version, os, build, installSource, region, rollout, installAllowlist, window, facts
  }

  public init(
    platform: [String]? = nil, version: VersionRange? = nil, os: VersionRange? = nil,
    build: NumberRange? = nil, installSource: [String]? = nil, region: [String]? = nil,
    rollout: Double? = nil, installAllowlist: [String]? = nil, window: TimeWindow? = nil,
    facts: [FactCondition]? = nil
  ) {
    self.platform = platform
    self.version = version
    self.os = os
    self.build = build
    self.installSource = installSource
    self.region = region
    self.rollout = rollout
    self.installAllowlist = installAllowlist
    self.window = window
    self.facts = facts
  }

  public init(from decoder: Decoder) throws {
    self = ManifestReader.condition(try JSONValue(from: decoder))
  }
}

/// One locale's strings.
public struct TextEntry: Sendable, Hashable, Codable {
  public var title, body, action: String?
  public init(title: String? = nil, body: String? = nil, action: String? = nil) {
    self.title = title
    self.body = body
    self.action = action
  }
}

/// `{ "<locale>": { "title"?, "body"?, "action"? } }`, in document order.
public struct LocalizedText: Sendable, Hashable, Codable {
  public var entries: [(locale: String, text: TextEntry)]

  public init(_ entries: [(locale: String, text: TextEntry)]) { self.entries = entries }

  public subscript(locale: String) -> TextEntry? { entries.first(where: { $0.locale == locale })?.text }

  public static func == (lhs: LocalizedText, rhs: LocalizedText) -> Bool {
    lhs.entries.count == rhs.entries.count
      && zip(lhs.entries, rhs.entries).allSatisfy { $0.locale == $1.locale && $0.text == $1.text }
  }

  public func hash(into hasher: inout Hasher) {
    for entry in entries {
      hasher.combine(entry.locale)
      hasher.combine(entry.text)
    }
  }

  public init(from decoder: Decoder) throws {
    self = ManifestReader.text(try JSONValue(from: decoder)) ?? LocalizedText([])
  }

  public func encode(to encoder: Encoder) throws {
    var c = encoder.container(keyedBy: AnyKey.self)
    for entry in entries { try c.encode(entry.text, forKey: AnyKey(entry.locale)) }
  }
}

/// How an app shows a message's body (spec §10): `plain` as it is, `markdown` rendered.
public enum TextFormat: String, Sendable, Hashable, Codable {
  case plain, markdown
  /// Anything but `markdown` reads as `plain`.
  static func read(_ v: JSONValue?) -> TextFormat { v?.stringValue == "markdown" ? .markdown : .plain }
}

public struct PlatformEntry: Sendable, Hashable, Codable {
  public var minimum, latest, minOs, storeUrl: String?
  public var skip, exempt: [String]?
  public var message: LocalizedText?
  public var format: TextFormat
  /// An https URL shown above the update prompt's title (spec §6.0). Kept as written; the
  /// evaluator uses it only when it is an `https://` URL.
  public var image: String?
  public init(
    minimum: String? = nil, latest: String? = nil, minOs: String? = nil, storeUrl: String? = nil,
    skip: [String]? = nil, exempt: [String]? = nil, message: LocalizedText? = nil,
    format: TextFormat = .plain, image: String? = nil
  ) {
    self.format = format
    self.image = image
    self.minimum = minimum
    self.latest = latest
    self.minOs = minOs
    self.storeUrl = storeUrl
    self.skip = skip
    self.exempt = exempt
    self.message = message
  }
}

public struct Rule: Sendable, Hashable, Codable {
  public var id: String
  public var when: Condition?
  public var outcome: Outcome
  public var target: String?
  public var message: LocalizedText?
  public var format: TextFormat
  /// An https URL shown above the update prompt's title (spec §6.0); wins over the platform's.
  public var image: String?
  public var url: String?
  public init(
    id: String, when: Condition? = nil, outcome: Outcome, target: String? = nil,
    message: LocalizedText? = nil, format: TextFormat = .plain, image: String? = nil, url: String? = nil
  ) {
    self.format = format
    self.image = image
    self.id = id
    self.when = when
    self.outcome = outcome
    self.target = target
    self.message = message
    self.url = url
  }
}

public enum NoticeStyle: String, Sendable, Hashable, Codable { case banner, sheet }

public struct Notice: Sendable, Hashable, Codable, Identifiable {
  public var id: String
  public var when: Condition?
  public var style: NoticeStyle
  public var dismissible: Bool
  public var url: String?
  public var text: LocalizedText
  public var format: TextFormat
  public init(
    id: String, when: Condition? = nil, style: NoticeStyle = .banner, dismissible: Bool = true,
    url: String? = nil, text: LocalizedText, format: TextFormat = .plain
  ) {
    self.format = format
    self.id = id
    self.when = when
    self.style = style
    self.dismissible = dismissible
    self.url = url
    self.text = text
  }
}

public enum FeedbackKind: String, Sendable, Hashable, Codable, CaseIterable {
  case bug, idea, question, praise
}

public enum EmailMode: String, Sendable, Hashable, Codable { case optional, required, hidden }

/// What raises a feedback prompt (spec §9.1). `allCases` is in spec order.
public enum FeedbackTrigger: String, Sendable, Hashable, Codable, CaseIterable {
  case shake, error, screenshot
}

/// `ask`: a prompt the app asks about first; `form`: open the form straight away; `off`.
public enum FeedbackTriggerAction: String, Sendable, Hashable, Codable { case ask, form, off }

/// `attach`: capture the screen when the trigger fires and pre-attach it; `offer`: the form offers
/// one; `off`.
public enum FeedbackScreenshotMode: String, Sendable, Hashable, Codable { case attach, offer, off }

/// One entry of `feedback.triggers` as written. A listed trigger with an unknown `action` is not
/// kept (it follows its legacy boolean); unknown `screenshot` and `kind` values read as unset.
public struct FeedbackTriggerSettings: Sendable, Hashable, Codable {
  public var action: FeedbackTriggerAction?
  public var screenshot: FeedbackScreenshotMode?
  public var kind: FeedbackKind?
  public var userCanDisable: Bool?
  public init(
    action: FeedbackTriggerAction? = nil, screenshot: FeedbackScreenshotMode? = nil, kind: FeedbackKind? = nil,
    userCanDisable: Bool? = nil
  ) {
    self.action = action
    self.screenshot = screenshot
    self.kind = kind
    self.userCanDisable = userCanDisable
  }
}

public struct FeedbackSettings: Sendable, Hashable, Codable {
  public var enabled: Bool?
  public var when: Condition?
  /// Legacy: `true` is `triggers[.shake] = .init(action: .ask)`.
  public var shake: Bool?
  /// Legacy: `true` is `triggers[.error] = .init(action: .ask)` (`ops.feedback.reportError`).
  public var onError: Bool?
  /// Per trigger; wins over `shake` and `onError` (spec §9.1).
  public var triggers: [FeedbackTrigger: FeedbackTriggerSettings]?
  public var screenshot: Bool?
  public var email: EmailMode?
  public var kinds: [FeedbackKind]?
  public var maxLength: Int?
  public init(
    enabled: Bool? = nil, when: Condition? = nil, shake: Bool? = nil, screenshot: Bool? = nil,
    email: EmailMode? = nil, kinds: [FeedbackKind]? = nil, maxLength: Int? = nil, onError: Bool? = nil,
    triggers: [FeedbackTrigger: FeedbackTriggerSettings]? = nil
  ) {
    self.triggers = triggers
    self.enabled = enabled
    self.when = when
    self.shake = shake
    self.onError = onError
    self.screenshot = screenshot
    self.email = email
    self.kinds = kinds
    self.maxLength = maxLength
  }
}

public struct ReviewMoment: Sendable, Hashable, Codable {
  public var id: String
  public var when: Condition?
  public var minSessions: Int?
  public var minDaysSinceInstall: Double?
  public var oncePerVersion: Bool?
  public init(
    id: String, when: Condition? = nil, minSessions: Int? = nil, minDaysSinceInstall: Double? = nil,
    oncePerVersion: Bool? = nil
  ) {
    self.id = id
    self.when = when
    self.minSessions = minSessions
    self.minDaysSinceInstall = minDaysSinceInstall
    self.oncePerVersion = oncePerVersion
  }
}

public struct ReviewSettings: Sendable, Hashable, Codable {
  public var enabled: Bool?
  public var cooldownDays: Double?
  public var maxPerYear: Int?
  public var moments: [ReviewMoment]
  public init(enabled: Bool? = nil, cooldownDays: Double? = nil, maxPerYear: Int? = nil, moments: [ReviewMoment] = []) {
    self.enabled = enabled
    self.cooldownDays = cooldownDays
    self.maxPerYear = maxPerYear
    self.moments = moments
  }
}

/// Manifest v1 (spec §1).
public struct Manifest: Sendable, Hashable, Codable {
  public var schemaVersion: Int = 1
  public var app: String?
  public var manifestVersion: Int?
  public var publishedAt: String?
  public var platforms: [String: PlatformEntry]
  public var rules: [Rule]
  public var notices: [Notice]
  public var feedback: FeedbackSettings?
  public var review: ReviewSettings?

  public init(
    app: String? = nil, manifestVersion: Int? = nil, publishedAt: String? = nil,
    platforms: [String: PlatformEntry] = [:], rules: [Rule] = [], notices: [Notice] = [],
    feedback: FeedbackSettings? = nil, review: ReviewSettings? = nil
  ) {
    self.app = app
    self.manifestVersion = manifestVersion
    self.publishedAt = publishedAt
    self.platforms = platforms
    self.rules = rules
    self.notices = notices
    self.feedback = feedback
    self.review = review
  }

  /// Lenient read (spec §1): `nil` when this is not JSON or not a v1 manifest; otherwise a
  /// manifest with malformed rules and notices dropped and unknown keys ignored.
  public static func parse(_ data: Data) -> Manifest? {
    JSONValue.parse(data).flatMap(parse)
  }

  /// Lenient read of an already parsed value. A JSON string is parsed as a document.
  public static func parse(_ value: JSONValue) -> Manifest? {
    if case .string(let text) = value { return parse(Data(text.utf8)) }
    return ManifestReader.manifest(value)
  }

  /// Decoding goes through the same lenient reader; it throws only where `parse` returns nil.
  public init(from decoder: Decoder) throws {
    guard let manifest = Manifest.parse(try JSONValue(from: decoder)) else {
      throw DecodingError.dataCorrupted(.init(codingPath: decoder.codingPath, debugDescription: "not a v1 manifest"))
    }
    self = manifest
  }
}

/// The lenient reader. Wrong-typed optional fields are ignored; see `Condition.malformed`.
enum ManifestReader {
  static func manifest(_ value: JSONValue) -> Manifest? {
    guard value.isObject, value["schemaVersion"]?.numberValue == 1 else { return nil }
    var m = Manifest()
    m.app = value["app"]?.stringValue
    m.manifestVersion = value["manifestVersion"]?.numberValue.flatMap { Int(exactly: $0) }
    m.publishedAt = value["publishedAt"]?.stringValue
    for (key, entry) in value["platforms"]?.objectValue ?? [] where entry.isObject {
      m.platforms[key] = platform(entry)
    }
    m.rules = (value["rules"]?.arrayValue ?? []).compactMap(rule)
    m.notices = (value["notices"]?.arrayValue ?? []).compactMap(notice)
    if let f = value["feedback"], f.isObject { m.feedback = feedback(f) }
    if let r = value["review"], r.isObject { m.review = review(r) }
    return m
  }

  static func strings(_ value: JSONValue?) -> [String]? {
    value?.arrayValue?.compactMap(\.stringValue)
  }

  static func platform(_ v: JSONValue) -> PlatformEntry {
    PlatformEntry(
      minimum: v["minimum"]?.stringValue, latest: v["latest"]?.stringValue,
      minOs: v["minOs"]?.stringValue, storeUrl: v["storeUrl"]?.stringValue,
      skip: strings(v["skip"]), exempt: strings(v["exempt"]), message: v["message"].flatMap(text),
      format: TextFormat.read(v["format"]), image: v["image"]?.stringValue)
  }

  static func readWhen(_ v: JSONValue?) -> Condition?? {
    guard let v else { return .some(nil) }
    let c = condition(v)
    return c.malformed ? nil : .some(c)  // malformed entry: drop it (spec §1)
  }

  static func rule(_ v: JSONValue) -> Rule? {
    guard let id = v["id"]?.stringValue, !id.isEmpty,
      let outcome = v["outcome"]?.stringValue.flatMap(Outcome.init(rawValue:)),
      let when = readWhen(v["when"])
    else { return nil }
    return Rule(
      id: id, when: when, outcome: outcome, target: v["target"]?.stringValue,
      message: v["message"].flatMap(text), format: TextFormat.read(v["format"]),
      image: v["image"]?.stringValue, url: v["url"]?.stringValue)
  }

  static func notice(_ v: JSONValue) -> Notice? {
    guard let id = v["id"]?.stringValue, !id.isEmpty, let t = v["text"], t.isObject,
      let when = readWhen(v["when"])
    else { return nil }
    return Notice(
      id: id, when: when, style: v["style"]?.stringValue.flatMap(NoticeStyle.init(rawValue:)) ?? .banner,
      dismissible: v["dismissible"]?.boolValue ?? true, url: v["url"]?.stringValue,
      text: text(t) ?? LocalizedText([]), format: TextFormat.read(v["format"]))
  }

  static func feedback(_ v: JSONValue) -> FeedbackSettings {
    var f = FeedbackSettings()
    f.enabled = v["enabled"]?.boolValue
    // A broken feedback condition hides feedback rather than showing it to everyone.
    if let w = v["when"] {
      let c = condition(w)
      if c.malformed { f.enabled = false } else { f.when = c }
    }
    f.shake = v["shake"]?.boolValue
    f.onError = v["onError"]?.boolValue
    if let raw = v["triggers"], raw.isObject {
      var triggers: [FeedbackTrigger: FeedbackTriggerSettings] = [:]
      for trigger in FeedbackTrigger.allCases {
        guard let t = raw[trigger.rawValue], t.isObject else { continue }
        var entry = FeedbackTriggerSettings()
        if let action = t["action"] {
          guard let known = action.stringValue.flatMap(FeedbackTriggerAction.init(rawValue:)) else { continue }
          entry.action = known
        }
        entry.screenshot = t["screenshot"]?.stringValue.flatMap(FeedbackScreenshotMode.init(rawValue:))
        entry.kind = t["kind"]?.stringValue.flatMap(FeedbackKind.init(rawValue:))
        entry.userCanDisable = t["userCanDisable"]?.boolValue
        triggers[trigger] = entry
      }
      f.triggers = triggers
    }
    f.screenshot = v["screenshot"]?.boolValue
    f.email = v["email"]?.stringValue.flatMap(EmailMode.init(rawValue:))
    f.kinds = v["kinds"]?.arrayValue?.compactMap { $0.stringValue.flatMap(FeedbackKind.init(rawValue:)) }
    f.maxLength = v["maxLength"]?.numberValue.map { Int($0) }
    return f
  }

  static func review(_ v: JSONValue) -> ReviewSettings {
    var r = ReviewSettings()
    r.enabled = v["enabled"]?.boolValue
    r.cooldownDays = v["cooldownDays"]?.numberValue
    r.maxPerYear = v["maxPerYear"]?.numberValue.map { Int($0) }
    r.moments = (v["moments"]?.arrayValue ?? []).compactMap { m -> ReviewMoment? in
      guard m.isObject, let id = m["id"]?.stringValue, let when = readWhen(m["when"]) else { return nil }
      var moment = ReviewMoment(id: id)
      moment.when = when
      moment.minSessions = m["minSessions"]?.numberValue.map { Int($0) }
      moment.minDaysSinceInstall = m["minDaysSinceInstall"]?.numberValue
      moment.oncePerVersion = m["oncePerVersion"]?.boolValue
      return moment
    }
    return r
  }

  static func text(_ v: JSONValue) -> LocalizedText? {
    guard let entries = v.objectValue else { return nil }
    return LocalizedText(
      entries.compactMap { key, value in
        guard value.isObject else { return nil }
        return (
          key,
          TextEntry(
            title: value["title"]?.stringValue, body: value["body"]?.stringValue,
            action: value["action"]?.stringValue)
        )
      })
  }

  static func condition(_ v: JSONValue) -> Condition {
    var c = Condition()
    guard v.isObject else {
      c.malformed = true
      return c
    }
    var bad = false
    func list(_ key: String) -> [String]? {
      guard let raw = v[key] else { return nil }
      guard let items = raw.arrayValue, let out = Optional(items.compactMap(\.stringValue)),
        out.count == items.count
      else {
        bad = true
        return nil
      }
      return out
    }
    if let p = v["platform"] {
      if let s = p.stringValue { c.platform = [s] } else { c.platform = list("platform") }
    }
    if let r = v["version"] {
      c.version = versionRange(r)
      if c.version == nil { bad = true }
    }
    if let r = v["os"] {
      c.os = versionRange(r)
      if c.os == nil { bad = true }
    }
    if let r = v["build"] {
      c.build = numberRange(r)
      if c.build == nil { bad = true }
    }
    c.installSource = list("installSource")
    c.region = list("region")
    if let r = v["rollout"] {
      c.rollout = r.numberValue
      if c.rollout == nil { bad = true }
    }
    c.installAllowlist = list("installAllowlist")
    if let w = v["window"] {
      if w.isObject {
        let from = w["from"], until = w["until"]
        if (from != nil && from?.stringValue == nil) || (until != nil && until?.stringValue == nil) { bad = true }
        c.window = TimeWindow(from: from?.stringValue, until: until?.stringValue)
      } else {
        bad = true
      }
    }
    if let f = v["facts"] {
      if let items = f.arrayValue {
        let parsed = items.compactMap(factCondition)
        if parsed.count != items.count { bad = true }
        c.facts = parsed
      } else {
        bad = true
      }
    }
    c.malformed = bad
    return c
  }

  static func versionRange(_ v: JSONValue) -> VersionRange? {
    guard v.isObject else { return nil }
    var r = VersionRange()
    for key in ["eq", "ne", "lt", "lte", "gt", "gte"] {
      guard let raw = v[key] else { continue }
      guard let s = raw.stringValue else { return nil }
      switch key {
      case "eq": r.eq = s
      case "ne": r.ne = s
      case "lt": r.lt = s
      case "lte": r.lte = s
      case "gt": r.gt = s
      default: r.gte = s
      }
    }
    if let raw = v["in"] {
      guard let items = raw.arrayValue else { return nil }
      let out = items.compactMap(\.stringValue)
      guard out.count == items.count else { return nil }
      r.in = out
    }
    return r
  }

  static func numberRange(_ v: JSONValue) -> NumberRange? {
    guard v.isObject else { return nil }
    var r = NumberRange()
    for key in ["eq", "ne", "lt", "lte", "gt", "gte"] {
      guard let raw = v[key] else { continue }
      guard let n = raw.numberValue else { return nil }
      switch key {
      case "eq": r.eq = n
      case "ne": r.ne = n
      case "lt": r.lt = n
      case "lte": r.lte = n
      case "gt": r.gt = n
      default: r.gte = n
      }
    }
    if let raw = v["in"] {
      guard let items = raw.arrayValue else { return nil }
      let out = items.compactMap(\.numberValue)
      guard out.count == items.count else { return nil }
      r.in = out
    }
    return r
  }

  static func factCondition(_ v: JSONValue) -> FactCondition? {
    guard v.isObject, let fact = v["fact"]?.stringValue else { return nil }
    var c = FactCondition(fact: fact)
    if let raw = v["eq"] { guard let x = FactValue(json: raw) else { return nil }; c.eq = x }
    if let raw = v["ne"] { guard let x = FactValue(json: raw) else { return nil }; c.ne = x }
    if let raw = v["in"] {
      guard let items = raw.arrayValue else { return nil }
      let out = items.compactMap(FactValue.init(json:))
      guard out.count == items.count else { return nil }
      c.in = out
    }
    for key in ["lt", "lte", "gt", "gte"] {
      guard let raw = v[key] else { continue }
      guard let n = raw.numberValue else { return nil }
      switch key {
      case "lt": c.lt = n
      case "lte": c.lte = n
      case "gt": c.gt = n
      default: c.gte = n
      }
    }
    if let raw = v["exists"] { guard let b = raw.boolValue else { return nil }; c.exists = b }
    return c
  }
}
