import Foundation

/// What evaluation knows about the device (spec §2).
public struct EvalContext: Sendable, Hashable {
  public var platform: String
  public var version: String
  public var build: Int?
  public var osVersion: String?
  public var region: String?
  public var locale: String?
  public var installSource: String?
  public var installId: String?
  public var installHash: String?
  public var now: Date

  public init(
    platform: String, version: String, build: Int? = nil, osVersion: String? = nil,
    region: String? = nil, locale: String? = nil, installSource: String? = nil,
    installId: String? = nil, installHash: String? = nil, now: Date = Date()
  ) {
    self.platform = platform
    self.version = version
    self.build = build
    self.osVersion = osVersion
    self.region = region
    self.locale = locale
    self.installSource = installSource
    self.installId = installId
    self.installHash = installHash
    self.now = now
  }
}

/// Parses ISO 8601 the way the manifest writes it: with or without fractional seconds, or a
/// plain date.
public func parseISODate(_ text: String) -> Date? {
  let t = text.trimmingCharacters(in: .whitespaces)
  if let d = try? Date(t, strategy: .iso8601) { return d }
  if let d = try? Date(t, strategy: Date.ISO8601FormatStyle(includingFractionalSeconds: true)) { return d }
  if let d = try? Date(t, strategy: Date.ISO8601FormatStyle().year().month().day()) { return d }
  return nil
}

func formatISODate(_ date: Date) -> String {
  date.formatted(Date.ISO8601FormatStyle())
}

private func versionRange(_ value: String?, _ range: VersionRange) -> Bool {
  guard let value else { return false }
  let cmp = { (other: String) in compareVersions(value, other) }
  if let x = range.eq, cmp(x) != 0 { return false }
  if let x = range.ne, cmp(x) == 0 { return false }
  if let x = range.lt, !(cmp(x) < 0) { return false }
  if let x = range.lte, !(cmp(x) <= 0) { return false }
  if let x = range.gt, !(cmp(x) > 0) { return false }
  if let x = range.gte, !(cmp(x) >= 0) { return false }
  if let x = range.in, !x.contains(where: { cmp($0) == 0 }) { return false }
  return true
}

private func numberRange(_ value: Int?, _ range: NumberRange) -> Bool {
  guard let value else { return false }
  let v = Double(value)
  if let x = range.eq, v != x { return false }
  if let x = range.ne, v == x { return false }
  if let x = range.lt, !(v < x) { return false }
  if let x = range.lte, !(v <= x) { return false }
  if let x = range.gt, !(v > x) { return false }
  if let x = range.gte, !(v >= x) { return false }
  if let x = range.in, !x.contains(v) { return false }
  return true
}

private func factHolds(_ facts: Facts, _ c: FactCondition) -> Bool {
  let value = facts[c.fact]
  let present = value != nil
  if let exists = c.exists, exists != present { return false }
  guard let value else {
    // A missing fact matches only `exists: false` and `ne`.
    var keys: [String] = []
    if c.eq != nil { keys.append("eq") }
    if c.ne != nil { keys.append("ne") }
    if c.in != nil { keys.append("in") }
    if c.lt != nil { keys.append("lt") }
    if c.lte != nil { keys.append("lte") }
    if c.gt != nil { keys.append("gt") }
    if c.gte != nil { keys.append("gte") }
    if c.exists != nil { keys.append("exists") }
    return !keys.isEmpty && keys.allSatisfy { $0 == "ne" || ($0 == "exists" && c.exists == false) }
  }
  if let x = c.eq, value != x { return false }
  if let x = c.ne, value == x { return false }
  if let x = c.in, !x.contains(value) { return false }
  let number: Double? = if case .number(let n) = value { n } else { nil }
  func numeric(_ bound: Double?, _ test: (Double, Double) -> Bool) -> Bool {
    guard let bound else { return true }
    guard let number else { return false }
    return test(number, bound)
  }
  return numeric(c.lt, <) && numeric(c.lte, <=) && numeric(c.gt, >) && numeric(c.gte, >=)
}

/// Spec §3. `key` is the id the rollout bucket is keyed by.
public func conditionMatches(_ when: Condition?, _ ctx: EvalContext, _ facts: Facts, key: String) -> Bool {
  guard let when else { return true }
  if when.malformed { return false }
  if let list = when.platform, !list.contains(ctx.platform) { return false }
  if let r = when.version, !versionRange(ctx.version, r) { return false }
  if let r = when.os, !versionRange(ctx.osVersion, r) { return false }
  if let r = when.build, !numberRange(ctx.build, r) { return false }
  if let list = when.installSource {
    guard let source = ctx.installSource, list.contains(source) else { return false }
  }
  if let list = when.region {
    guard let region = ctx.region?.uppercased(), list.contains(where: { $0.uppercased() == region }) else {
      return false
    }
  }
  if let rollout = when.rollout, !inRollout(key, ctx.installId, rollout) { return false }
  if let list = when.installAllowlist {
    guard let hash = ctx.installHash?.lowercased(), list.contains(where: { $0.lowercased() == hash }) else {
      return false
    }
  }
  if let window = when.window {
    if let from = window.from, let date = parseISODate(from), ctx.now < date { return false }
    if let until = window.until {
      guard let date = parseISODate(until), ctx.now < date else { return false }
    }
  }
  if let list = when.facts, !list.allSatisfy({ factHolds(facts, $0) }) { return false }
  return true
}

public enum UpdateReason: String, Sendable, Hashable, Codable {
  case exempt, rule
  case belowMinimum = "below_minimum"
  case belowLatest = "below_latest"
  case upToDate = "up_to_date"
  case osUnsupported = "os_unsupported"
  case storeNotReady = "store_not_ready"
  case noPlatform = "no_platform"
  case noManifest = "no_manifest"
}

/// The update outcome (spec §6).
public struct UpdateResult: Sendable, Hashable, Codable {
  public var outcome: Outcome
  public var reason: UpdateReason
  public var ruleId: String?
  public var target: String?
  public var storeUrl: String?
  public var url: String?
  public var message: LocalizedText?
  /// How to show `message`; set whenever `message` is (spec §10).
  public var format: TextFormat?
  /// An https URL for the update screen's image (spec §6.0).
  public var image: String?

  public init(
    outcome: Outcome, reason: UpdateReason, ruleId: String? = nil, target: String? = nil,
    storeUrl: String? = nil, url: String? = nil, message: LocalizedText? = nil,
    format: TextFormat? = nil, image: String? = nil
  ) {
    self.format = format
    self.image = image
    self.outcome = outcome
    self.reason = reason
    self.ruleId = ruleId
    self.target = target
    self.storeUrl = storeUrl
    self.url = url
    self.message = message
  }

  public static let noManifest = UpdateResult(outcome: .none, reason: .noManifest)
}

/// Spec §6. `storeVersion` is the version the store serves now, when it was looked up.
public func evaluateUpdate(
  _ manifest: Manifest?, _ ctx: EvalContext, facts: Facts = [:], storeVersion: String? = nil
) -> UpdateResult {
  guard let manifest else { return .noManifest }
  let p = manifest.platforms[ctx.platform]
  let cmp = { (other: String) in compareVersions(ctx.version, other) }
  let storeUrl = p?.storeUrl

  if let exempt = p?.exempt, exempt.contains(where: { cmp($0) == 0 }) {
    return UpdateResult(outcome: .none, reason: .exempt, storeUrl: storeUrl)
  }

  var result: UpdateResult
  if let rule = manifest.rules.first(where: { conditionMatches($0.when, ctx, facts, key: $0.id) }) {
    result = UpdateResult(
      outcome: rule.outcome, reason: .rule, ruleId: rule.id, target: rule.target ?? p?.latest,
      storeUrl: storeUrl, url: rule.url, message: rule.message ?? p?.message,
      format: rule.message != nil ? rule.format : p?.message != nil ? p?.format : nil,
      image: imageOf(rule.image) ?? imageOf(p?.image))
  } else {
    guard let p else { return UpdateResult(outcome: .none, reason: .noPlatform) }
    if let minimum = p.minimum, cmp(minimum) < 0 {
      result = UpdateResult(outcome: .required, reason: .belowMinimum)
    } else if let latest = p.latest, cmp(latest) < 0, !(p.skip ?? []).contains(where: { cmp($0) == 0 }) {
      result = UpdateResult(outcome: .recommended, reason: .belowLatest)
    } else {
      result = UpdateResult(outcome: .none, reason: .upToDate)
    }
    result.storeUrl = storeUrl
    result.target = p.latest ?? p.minimum
    if result.outcome != .none, let message = p.message {
      result.message = message
      result.format = p.format
    }
    if result.outcome != .none { result.image = imageOf(p.image) }
  }

  // Floor: the minimum version is a hard line no rule can soften.
  if result.reason == .rule, let minimum = p?.minimum, cmp(minimum) < 0, result.outcome < .required {
    result.outcome = .required
    result.reason = .belowMinimum
    result.ruleId = nil
    if result.target == nil { result.target = p?.latest ?? p?.minimum }
  }

  if result.outcome == .required || result.outcome == .recommended {
    let none = { (reason: UpdateReason) in UpdateResult(outcome: .none, reason: reason, storeUrl: storeUrl) }
    if let target = result.target, cmp(target) >= 0 { return none(.upToDate) }
    if let minOs = p?.minOs, let os = ctx.osVersion, compareVersions(os, minOs) < 0 {
      return none(.osUnsupported)
    }
    if let target = result.target, let storeVersion, compareVersions(storeVersion, target) < 0 {
      return none(.storeNotReady)
    }
  }
  return result
}

/// Spec §6: only an `https://` URL counts as an image; anything else is left out.
public func imageOf(_ value: String?) -> String? {
  guard let value, value.range(of: #"^https://\S+\z"#, options: [.regularExpression, .caseInsensitive]) != nil
  else { return nil }
  return value
}

/// Spec §7.
public func evaluateNotices(
  _ manifest: Manifest?, _ ctx: EvalContext, facts: Facts = [:], dismissed: Set<String> = []
) -> [Notice] {
  (manifest?.notices ?? []).filter {
    !dismissed.contains($0.id) && conditionMatches($0.when, ctx, facts, key: $0.id)
  }
}

public struct ReviewPrompt: Sendable, Hashable, Codable {
  public var at: Date
  public var version: String
  public init(at: Date, version: String) {
    self.at = at
    self.version = version
  }
}

public struct ReviewHistory: Sendable, Hashable, Codable {
  public var sessions: Int
  /// The first launch the SDK saw.
  public var firstSeenAt: Date
  public var prompts: [ReviewPrompt]
  public init(sessions: Int, firstSeenAt: Date, prompts: [ReviewPrompt] = []) {
    self.sessions = sessions
    self.firstSeenAt = firstSeenAt
    self.prompts = prompts
  }
}

public enum ReviewReason: String, Sendable, Hashable, Codable {
  case disabled
  case unknownMoment = "unknown_moment"
  case condition
  case minSessions = "min_sessions"
  case minDays = "min_days"
  case oncePerVersion = "once_per_version"
  case cooldown
  case yearlyCap = "yearly_cap"
  case ok
  /// Runtime only: an update outcome of required or block is showing.
  case updatePending = "update_pending"
  /// Runtime only: no ReviewPresenter plugin is installed.
  case noPresenter = "no_presenter"
}

public struct ReviewDecision: Sendable, Hashable {
  public var show: Bool
  public var reason: ReviewReason
  public init(show: Bool, reason: ReviewReason) {
    self.show = show
    self.reason = reason
  }
}

private let day: TimeInterval = 86_400

/// Spec §8.
public func evaluateReview(
  _ manifest: Manifest?, _ ctx: EvalContext, facts: Facts = [:], moment momentId: String,
  history: ReviewHistory
) -> ReviewDecision {
  let no = { (reason: ReviewReason) in ReviewDecision(show: false, reason: reason) }
  guard let review = manifest?.review, review.enabled != false else { return no(.disabled) }
  guard let moment = review.moments.first(where: { $0.id == momentId }) else { return no(.unknownMoment) }
  if !conditionMatches(moment.when, ctx, facts, key: moment.id) { return no(.condition) }
  if history.sessions < (moment.minSessions ?? 0) { return no(.minSessions) }
  let now = ctx.now
  if now.timeIntervalSince(history.firstSeenAt) / day < (moment.minDaysSinceInstall ?? 0) {
    return no(.minDays)
  }
  if moment.oncePerVersion ?? true, history.prompts.contains(where: { compareVersions($0.version, ctx.version) == 0 }) {
    return no(.oncePerVersion)
  }
  let times = history.prompts.map(\.at)
  if let last = times.max(), now.timeIntervalSince(last) / day < (review.cooldownDays ?? 120) {
    return no(.cooldown)
  }
  if times.filter({ now.timeIntervalSince($0) < 365 * day }).count >= (review.maxPerYear ?? 3) {
    return no(.yearlyCap)
  }
  return ReviewDecision(show: true, reason: .ok)
}

/// The resolved feedback settings (spec §9).
/// How one trigger behaves, resolved from the manifest (spec §9.1).
public struct FeedbackTriggerConfig: Sendable, Hashable {
  public var action: FeedbackTriggerAction
  public var screenshot: FeedbackScreenshotMode
  public var kind: FeedbackKind?
  public var userCanDisable: Bool

  public init(
    action: FeedbackTriggerAction = .off, screenshot: FeedbackScreenshotMode = .offer, kind: FeedbackKind? = nil,
    userCanDisable: Bool = false
  ) {
    self.action = action
    self.screenshot = screenshot
    self.kind = kind
    self.userCanDisable = userCanDisable
  }
}

public struct FeedbackConfig: Sendable, Hashable {
  public var enabled: Bool
  /// The shake trigger's action is not `off`.
  public var shake: Bool
  /// The error trigger's action is not `off`.
  public var onError: Bool
  public var screenshot: Bool
  public var email: EmailMode
  public var kinds: [FeedbackKind]
  public var maxLength: Int
  /// Every trigger, resolved (spec §9.1).
  public var triggers: [FeedbackTrigger: FeedbackTriggerConfig]

  /// `triggers` defaults to `ask` for `shake` / `onError` when they are true, `off` otherwise.
  public init(
    enabled: Bool = true, shake: Bool = false, screenshot: Bool = true, email: EmailMode = .optional,
    kinds: [FeedbackKind] = FeedbackKind.allCases, maxLength: Int = 4000, onError: Bool = false,
    triggers: [FeedbackTrigger: FeedbackTriggerConfig]? = nil
  ) {
    let mode: FeedbackScreenshotMode = screenshot ? .offer : .off
    let resolved =
      triggers ?? [
        .shake: FeedbackTriggerConfig(action: shake ? .ask : .off, screenshot: mode),
        .error: FeedbackTriggerConfig(action: onError ? .ask : .off, screenshot: mode),
        .screenshot: FeedbackTriggerConfig(action: .off, screenshot: mode),
      ]
    self.enabled = enabled
    self.triggers = resolved
    self.shake = resolved[.shake].map { $0.action != .off } ?? false
    self.onError = resolved[.error].map { $0.action != .off } ?? false
    self.screenshot = screenshot
    self.email = email
    self.kinds = kinds
    self.maxLength = maxLength
  }

  /// One trigger's config (`off` when missing).
  public func trigger(_ trigger: FeedbackTrigger) -> FeedbackTriggerConfig {
    triggers[trigger] ?? FeedbackTriggerConfig(screenshot: screenshot ? .offer : .off)
  }
}

/// Spec §9.1: a listed trigger is `ask` unless it says otherwise; an unlisted one follows its
/// legacy boolean. Screenshots off in the manifest turn every mode off.
func resolveFeedbackTrigger(_ t: FeedbackTriggerSettings?, legacy: Bool?, screenshots: Bool) -> FeedbackTriggerConfig {
  guard let t else {
    return FeedbackTriggerConfig(action: legacy == true ? .ask : .off, screenshot: screenshots ? .offer : .off)
  }
  return FeedbackTriggerConfig(
    action: t.action ?? .ask, screenshot: screenshots ? (t.screenshot ?? .offer) : .off, kind: t.kind,
    userCanDisable: t.userCanDisable == true)
}

/// Spec §9.
public func resolveFeedbackConfig(_ manifest: Manifest?, _ ctx: EvalContext, facts: Facts = [:]) -> FeedbackConfig {
  let f = manifest?.feedback ?? FeedbackSettings()
  let screenshot = f.screenshot ?? true
  let listed = f.triggers ?? [:]
  return FeedbackConfig(
    enabled: (f.enabled ?? true) && conditionMatches(f.when, ctx, facts, key: "feedback"),
    screenshot: screenshot,
    email: f.email ?? .optional,
    kinds: (f.kinds?.isEmpty == false) ? f.kinds! : FeedbackKind.allCases,
    maxLength: f.maxLength ?? 4000,
    triggers: [
      .shake: resolveFeedbackTrigger(listed[.shake], legacy: f.shake, screenshots: screenshot),
      .error: resolveFeedbackTrigger(listed[.error], legacy: f.onError, screenshots: screenshot),
      .screenshot: resolveFeedbackTrigger(listed[.screenshot], legacy: nil, screenshots: screenshot),
    ])
}

/// Spec §6.1: what identifies an update prompt. Same rule, target and text give the same key, so a
/// dismissal sticks; new text for the same target gives a new key. `nil` for `.none`.
public func updatePromptKey(_ result: UpdateResult) -> String? {
  guard result.outcome != .none else { return nil }
  var content = (result.format ?? .plain).rawValue + "\n"
  let entries = (result.message?.entries ?? []).sorted {
    Array($0.locale.utf8).lexicographicallyPrecedes(Array($1.locale.utf8))
  }
  for entry in entries {
    content += entry.locale + "\u{1F}" + (entry.text.title ?? "") + "\u{1F}" + (entry.text.body ?? "") + "\u{1F}"
      + (entry.text.action ?? "") + "\u{1E}"
  }
  let hash = String(fnv1a32(content), radix: 16)
  let hex8 = String(repeating: "0", count: max(0, 8 - hash.count)) + hash
  return "\(result.outcome.rawValue):\(result.ruleId ?? ""):\(result.target ?? ""):\(hex8)"
}

/// Spec §10: exact locale, then its language, then `en`, then the first entry.
public func pickText(_ text: LocalizedText?, locale: String?) -> TextEntry? {
  guard let text, !text.entries.isEmpty else { return nil }
  func find(_ wanted: String) -> TextEntry? {
    text.entries.first(where: { $0.locale.lowercased() == wanted.lowercased() })?.text
  }
  let language = locale?.split(whereSeparator: { $0 == "-" || $0 == "_" }).first.map(String.init)
  return (locale.flatMap(find)) ?? (language.flatMap(find)) ?? find("en") ?? text.entries[0].text
}
