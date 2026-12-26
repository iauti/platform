import Foundation

/// The push service a token belongs to (spec §13.1). Optional: the server infers it.
public enum PushTokenType: String, Sendable, Hashable, Codable, CaseIterable {
  case apns, fcm, expo
}

/// Who this install is, as far as the app chose to tell (`identify`). Personal data once it points
/// at a person: mention it in your privacy policy and call `resetIdentity()` on sign-out.
public struct Identity: Sendable, Hashable, Codable {
  /// Your own user id. Leave unset for anonymous installs.
  public var userId: String?
  /// Short, flat values: plan, cohort. Strings, numbers, booleans or null.
  public var traits: [String: JSONValue]?
  /// The APNs / FCM / Expo token, so the dashboard can remind outdated installs to update.
  public var pushToken: String?
  /// Which service issued `pushToken`. Left out, the server infers it (spec §13.1).
  public var pushTokenType: PushTokenType?

  public init(
    userId: String? = nil, traits: [String: JSONValue]? = nil, pushToken: String? = nil,
    pushTokenType: PushTokenType? = nil
  ) {
    self.userId = userId
    self.traits = traits
    self.pushToken = pushToken
    self.pushTokenType = pushTokenType
  }

  /// `userId` and `pushToken` replace when given; `traits` merge. A new `pushToken` brings its own
  /// type (none when not given): the old type described the old token.
  public func merged(with next: Identity) -> Identity {
    var out = self
    if let u = next.userId { out.userId = u }
    if let p = next.pushToken {
      out.pushToken = p
      out.pushTokenType = next.pushTokenType
    } else if let t = next.pushTokenType {
      out.pushTokenType = t
    }
    if let t = next.traits { out.traits = (traits ?? [:]).merging(t) { _, new in new } }
    return out
  }

  enum CodingKeys: String, CodingKey { case userId, traits, pushToken, pushTokenType }

  public func encode(to encoder: Encoder) throws {
    var c = encoder.container(keyedBy: CodingKeys.self)
    try c.encodeIfPresent(userId, forKey: .userId)
    try c.encodeIfPresent(traits, forKey: .traits)
    try c.encodeIfPresent(pushToken, forKey: .pushToken)
    try c.encodeIfPresent(pushTokenType, forKey: .pushTokenType)
  }

  public init(from decoder: Decoder) throws {
    let c = try decoder.container(keyedBy: CodingKeys.self)
    userId = try c.decodeIfPresent(String.self, forKey: .userId)
    traits = try c.decodeIfPresent([String: JSONValue].self, forKey: .traits)
    pushToken = try c.decodeIfPresent(String.self, forKey: .pushToken)
    // Lenient: an unknown type reads as none (the server infers it).
    pushTokenType = (try? c.decodeIfPresent(String.self, forKey: .pushTokenType)).flatMap { $0.flatMap(PushTokenType.init(rawValue:)) }
  }
}

/// A check-in (spec §12): what this install runs, so the dashboard can count installs per version.
public struct PresenceSnapshot: Sendable, Hashable, Codable {
  public struct App: Sendable, Hashable, Codable {
    public var id: String
    public var platform: String
    public var version: String
    public var build: Int?
    public var osVersion: String?
    public var locale: String?
    public var region: String?
    public var installSource: String?

    public init(
      id: String, platform: String, version: String, build: Int? = nil, osVersion: String? = nil,
      locale: String? = nil, region: String? = nil, installSource: String? = nil
    ) {
      self.id = id
      self.platform = platform
      self.version = version
      self.build = build
      self.osVersion = osVersion?.nilIfEmpty
      self.locale = locale?.nilIfEmpty
      self.region = region?.nilIfEmpty
      self.installSource = installSource?.nilIfEmpty
    }

    enum CodingKeys: String, CodingKey { case id, platform, version, build, osVersion, locale, region, installSource }

    public func encode(to encoder: Encoder) throws {
      var c = encoder.container(keyedBy: CodingKeys.self)
      try c.encode(id, forKey: .id)
      try c.encode(platform, forKey: .platform)
      try c.encode(version, forKey: .version)
      try c.encodeIfPresent(build, forKey: .build)
      try c.encodeIfPresent(osVersion, forKey: .osVersion)
      try c.encodeIfPresent(locale, forKey: .locale)
      try c.encodeIfPresent(region, forKey: .region)
      try c.encodeIfPresent(installSource, forKey: .installSource)
    }
  }

  /// The final update decision the app acts on.
  public struct Update: Sendable, Hashable, Codable {
    public var outcome: String
    public var ruleId: String?
    public var target: String?

    public init(outcome: String, ruleId: String? = nil, target: String? = nil) {
      self.outcome = outcome
      self.ruleId = ruleId?.nilIfEmpty
      self.target = target?.nilIfEmpty
    }

    enum CodingKeys: String, CodingKey { case outcome, ruleId, target }

    public func encode(to encoder: Encoder) throws {
      var c = encoder.container(keyedBy: CodingKeys.self)
      try c.encode(outcome, forKey: .outcome)
      try c.encodeIfPresent(ruleId, forKey: .ruleId)
      try c.encodeIfPresent(target, forKey: .target)
    }
  }

  public var installId: String
  public var app: App
  public var sessions: Int
  public var firstSeenAt: Date
  /// Left out without a manifest.
  public var update: Update?
  /// Only after `identify`.
  public var identity: Identity?
  public var at: Date

  public init(
    installId: String, app: App, sessions: Int, firstSeenAt: Date, update: Update?, identity: Identity?, at: Date
  ) {
    self.installId = installId
    self.app = app
    self.sessions = sessions
    self.firstSeenAt = firstSeenAt
    self.update = update
    self.identity = identity
    self.at = at
  }

  enum CodingKeys: String, CodingKey { case installId, app, sessions, firstSeenAt, update, identity, at }

  public func encode(to encoder: Encoder) throws {
    var c = encoder.container(keyedBy: CodingKeys.self)
    try c.encode(installId, forKey: .installId)
    try c.encode(app, forKey: .app)
    try c.encode(sessions, forKey: .sessions)
    try c.encode(formatISODate(firstSeenAt), forKey: .firstSeenAt)
    try c.encodeIfPresent(update, forKey: .update)
    try c.encodeIfPresent(identity, forKey: .identity)
    try c.encode(formatISODate(at), forKey: .at)
  }

  public init(from decoder: Decoder) throws {
    let c = try decoder.container(keyedBy: CodingKeys.self)
    installId = try c.decode(String.self, forKey: .installId)
    app = try c.decode(App.self, forKey: .app)
    sessions = try c.decode(Int.self, forKey: .sessions)
    firstSeenAt = parseISODate(try c.decode(String.self, forKey: .firstSeenAt)) ?? Date(timeIntervalSince1970: 0)
    update = try c.decodeIfPresent(Update.self, forKey: .update)
    identity = try c.decodeIfPresent(Identity.self, forKey: .identity)
    at = parseISODate(try c.decode(String.self, forKey: .at)) ?? Date(timeIntervalSince1970: 0)
  }

  /// The spec §12 JSON, keys sorted.
  public func jsonData() throws -> Data {
    let encoder = JSONEncoder()
    encoder.outputFormatting = [.sortedKeys]
    return try encoder.encode(self)
  }

  /// Spec §12: what makes a check-in worth sending before the interval (app, update, identity;
  /// keys sorted). Sessions and timestamps are not part of it.
  public var dedupKey: String { presenceKey(app: app, update: update, identity: identity) }
}

/// Spec §12 dedup key for the parts of a snapshot that matter.
public func presenceKey(app: PresenceSnapshot.App, update: PresenceSnapshot.Update?, identity: Identity?) -> String {
  struct Key: Encodable {
    let app: PresenceSnapshot.App
    let update: PresenceSnapshot.Update?
    let identity: Identity?
  }
  let encoder = JSONEncoder()
  encoder.outputFormatting = [.sortedKeys]
  let data = (try? encoder.encode(Key(app: app, update: update, identity: identity))) ?? Data()
  return String(decoding: data, as: UTF8.self)
}

/// Spec §12: send now when forced, the first time, when the key changed, or once the interval passed.
public func checkInDue(
  lastKey: String?, lastAt: Date?, key: String, now: Date, interval: TimeInterval, force: Bool = false
) -> Bool {
  guard !force, let lastKey, let lastAt else { return true }
  return lastKey != key || now.timeIntervalSince(lastAt) >= interval
}

/// Receives check-ins (on start, refresh, when the update decision changes, after `identify`).
/// Throwing is fine: a failed check-in is not queued, the next start or refresh sends a fresh one.
public protocol PresenceSink: Sendable {
  var name: String { get }
  func report(_ snapshot: PresenceSnapshot) async throws
}

extension String {
  var nilIfEmpty: String? { isEmpty ? nil : self }
}
