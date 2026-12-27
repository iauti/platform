import Foundation

/// A file attached to a report. Either `data` (sent as base64) or `url` is set.
public struct Attachment: Sendable, Hashable, Codable {
  public var filename: String
  public var contentType: String
  public var data: Data?
  public var url: String?
  public var bytes: Int

  public init(filename: String, contentType: String, data: Data? = nil, url: String? = nil, bytes: Int? = nil) {
    self.filename = filename
    self.contentType = contentType
    self.data = data
    self.url = url
    self.bytes = bytes ?? data?.count ?? 0
  }

  enum CodingKeys: String, CodingKey { case filename, contentType, data, url, bytes }

  public func encode(to encoder: Encoder) throws {
    var c = encoder.container(keyedBy: CodingKeys.self)
    try c.encode(filename, forKey: .filename)
    try c.encode(contentType, forKey: .contentType)
    try c.encode(data?.base64EncodedString(), forKey: .data)
    try c.encode(url, forKey: .url)
    try c.encode(bytes, forKey: .bytes)
  }

  public init(from decoder: Decoder) throws {
    let c = try decoder.container(keyedBy: CodingKeys.self)
    filename = try c.decode(String.self, forKey: .filename)
    contentType = try c.decode(String.self, forKey: .contentType)
    data = try c.decodeIfPresent(String.self, forKey: .data).flatMap { Data(base64Encoded: $0) }
    url = try c.decodeIfPresent(String.self, forKey: .url)
    bytes = try c.decodeIfPresent(Int.self, forKey: .bytes) ?? data?.count ?? 0
  }
}

/// What the user typed. The SDK adds the rest.
public struct FeedbackDraft: Sendable, Hashable {
  public var kind: FeedbackKind
  public var message: String
  public var email: String?
  public var attachments: [Attachment]

  public init(kind: FeedbackKind = .bug, message: String, email: String? = nil, attachments: [Attachment] = []) {
    self.kind = kind
    self.message = message
    self.email = email
    self.attachments = attachments
  }
}

/// The report a sink receives (spec §11). Everything in it is shown to the user first.
public struct FeedbackReport: Sendable, Hashable, Codable, Identifiable {
  public struct App: Sendable, Hashable, Codable {
    public var id: String
    public var platform: String
    public var version: String
    public var build: Int?
    public var osVersion: String?
    public var locale: String?
    /// Where this build came from (`appstore`, `testflight`, `dev`…). Left out when unknown.
    public var installSource: String?

    public init(
      id: String, platform: String, version: String, build: Int? = nil, osVersion: String? = nil,
      locale: String? = nil, installSource: String? = nil
    ) {
      self.id = id
      self.platform = platform
      self.version = version
      self.build = build
      self.osVersion = osVersion
      self.locale = locale
      self.installSource = installSource
    }

    enum CodingKeys: String, CodingKey { case id, platform, version, build, osVersion, locale, installSource }

    public func encode(to encoder: Encoder) throws {
      var c = encoder.container(keyedBy: CodingKeys.self)
      try c.encode(id, forKey: .id)
      try c.encode(platform, forKey: .platform)
      try c.encode(version, forKey: .version)
      try c.encode(build, forKey: .build)
      try c.encode(osVersion, forKey: .osVersion)
      try c.encode(locale, forKey: .locale)
      try c.encodeIfPresent(installSource, forKey: .installSource)
    }
  }

  public struct Update: Sendable, Hashable, Codable {
    public var ruleId: String?
    public var outcome: Outcome
    public var manifestVersion: Int?

    public init(ruleId: String? = nil, outcome: Outcome, manifestVersion: Int? = nil) {
      self.ruleId = ruleId
      self.outcome = outcome
      self.manifestVersion = manifestVersion
    }

    enum CodingKeys: String, CodingKey { case ruleId, outcome, manifestVersion }

    public func encode(to encoder: Encoder) throws {
      var c = encoder.container(keyedBy: CodingKeys.self)
      try c.encode(ruleId, forKey: .ruleId)
      try c.encode(outcome, forKey: .outcome)
      try c.encode(manifestVersion, forKey: .manifestVersion)
    }
  }

  /// Random; also the idempotency key.
  public var id: String
  public var kind: FeedbackKind
  public var message: String
  public var email: String?
  public var context: [String: String]
  public var attachments: [Attachment]
  public var app: App
  public var update: Update
  public var createdAt: Date

  enum CodingKeys: String, CodingKey {
    case id, kind, message, email, context, attachments, app, update, createdAt
  }

  public init(
    id: String, kind: FeedbackKind, message: String, email: String?, context: [String: String],
    attachments: [Attachment], app: App, update: Update, createdAt: Date
  ) {
    self.id = id
    self.kind = kind
    self.message = message
    self.email = email
    self.context = context
    self.attachments = attachments
    self.app = app
    self.update = update
    self.createdAt = createdAt
  }

  public func encode(to encoder: Encoder) throws {
    var c = encoder.container(keyedBy: CodingKeys.self)
    try c.encode(id, forKey: .id)
    try c.encode(kind, forKey: .kind)
    try c.encode(message, forKey: .message)
    try c.encode(email, forKey: .email)
    try c.encode(context, forKey: .context)
    try c.encode(attachments, forKey: .attachments)
    try c.encode(app, forKey: .app)
    try c.encode(update, forKey: .update)
    try c.encode(formatISODate(createdAt), forKey: .createdAt)
  }

  public init(from decoder: Decoder) throws {
    let c = try decoder.container(keyedBy: CodingKeys.self)
    id = try c.decode(String.self, forKey: .id)
    kind = try c.decode(FeedbackKind.self, forKey: .kind)
    message = try c.decode(String.self, forKey: .message)
    email = try c.decodeIfPresent(String.self, forKey: .email)
    context = try c.decodeIfPresent([String: String].self, forKey: .context) ?? [:]
    attachments = try c.decodeIfPresent([Attachment].self, forKey: .attachments) ?? []
    app = try c.decode(App.self, forKey: .app)
    update = try c.decode(Update.self, forKey: .update)
    createdAt = parseISODate(try c.decode(String.self, forKey: .createdAt)) ?? Date()
  }

  /// The report as spec §11 JSON, keys sorted.
  public func jsonData() throws -> Data {
    let encoder = JSONEncoder()
    encoder.outputFormatting = [.sortedKeys]
    return try encoder.encode(self)
  }
}

public enum FeedbackValidationError: String, Sendable, Hashable, Error {
  case empty
  case tooLong = "too_long"
  case invalidEmail = "invalid_email"
  case emailRequired = "email_required"
  /// No FeedbackSink plugin is installed.
  case noSink = "no_sink"
}

public enum SubmitResult: Sendable, Hashable {
  /// The primary sink accepted the report.
  case sent(reportId: String, threadToken: String?)
  /// Saved on the device; the queue keeps trying.
  case queued(reportId: String)
  /// Nothing was saved or sent.
  case invalid(FeedbackValidationError)

  public var reportId: String? {
    switch self {
    case .sent(let id, _), .queued(let id): id
    case .invalid: nil
    }
  }
}

/// Spec §9 limits applied to a draft. Returns the cleaned email (nil when hidden or empty).
func validateFeedbackDraft(_ draft: FeedbackDraft, config: FeedbackConfig) -> Result<String?, FeedbackValidationError> {
  let message = draft.message.trimmingCharacters(in: .whitespacesAndNewlines)
  if message.isEmpty { return .failure(.empty) }
  if draft.message.count > config.maxLength { return .failure(.tooLong) }
  if config.email == .hidden { return .success(nil) }
  let email = draft.email?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
  if email.isEmpty { return config.email == .required ? .failure(.emailRequired) : .success(nil) }
  if !isPlausibleEmail(email) { return .failure(.invalidEmail) }
  return .success(email)
}

func isPlausibleEmail(_ email: String) -> Bool {
  let parts = email.split(separator: "@", omittingEmptySubsequences: false)
  guard parts.count == 2, !parts[0].isEmpty, !email.contains(where: \.isWhitespace) else { return false }
  let domain = parts[1]
  guard let dot = domain.lastIndex(of: "."), dot != domain.startIndex,
    domain.index(after: dot) != domain.endIndex
  else { return false }
  return true
}

// MARK: Prompts (spec §9.1)

/// A moment to offer the feedback form: the user shook the device, took a screenshot, or an error
/// happened. For `.ask` the app asks first ("Something went wrong. Tell us what happened?"); for
/// `.form` it opens the form straight away. A report sent while the prompt is up carries it as
/// context (`trigger`, `error.name`, `sentry.event`).
public struct FeedbackPrompt: Sendable, Hashable {
  public typealias Trigger = FeedbackTrigger
  public enum Action: String, Sendable, Hashable { case ask, form }

  public var trigger: Trigger
  /// `.ask`: ask first; `.form`: open the feedback form directly.
  public var action: Action
  /// When it was raised.
  public var at: Date
  /// The kind the form starts on, when the manifest sets one for this trigger.
  public var kind: FeedbackKind?
  /// The screen captured when the trigger fired (`screenshot: attach`). Pre-attach it and let the
  /// user remove it; it is sent only if it is in the draft the user sends.
  public var screenshot: Attachment?
  /// How the form treats screenshots for this trigger.
  public var screenshotMode: FeedbackScreenshotMode
  /// The error tracker's event id (Sentry), when there is one.
  public var eventId: String?
  /// The error's type, e.g. `URLError`. Never its message.
  public var errorName: String?
  /// Who reported the error: `sentry`, or what the app passed.
  public var source: String?

  public init(
    trigger: Trigger, action: Action = .ask, at: Date, kind: FeedbackKind? = nil, screenshot: Attachment? = nil,
    screenshotMode: FeedbackScreenshotMode = .offer, eventId: String? = nil, errorName: String? = nil,
    source: String? = nil
  ) {
    self.trigger = trigger
    self.action = action
    self.at = at
    self.kind = kind
    self.screenshot = screenshot
    self.screenshotMode = screenshotMode
    self.eventId = eventId
    self.errorName = errorName
    self.source = source
  }

  /// What a report sent while this prompt is up gets in its context.
  public var context: [String: String] {
    var lines = ["trigger": trigger.rawValue]
    lines["error.name"] = errorName
    lines["error.source"] = source
    lines["sentry.event"] = eventId
    return lines
  }
}

/// A switch the user can flip on their device ("Shake to report a problem"), spec §9.1.
public struct FeedbackTriggerSwitch: Sendable, Hashable {
  public var trigger: FeedbackTrigger
  public var on: Bool
  public init(trigger: FeedbackTrigger, on: Bool) {
    self.trigger = trigger
    self.on = on
  }
}

/// Spec §9.1: identifier-like values only. Anything else may be a message and is dropped.
enum PromptFilter {
  /// An error type: `^[A-Za-z_$][\w$.]{0,63}$`.
  static func errorName(_ value: String?) -> String? {
    guard let value, (1...64).contains(value.unicodeScalars.count) else { return nil }
    for (i, c) in value.unicodeScalars.enumerated() {
      let ok = isLetter(c) || c == "_" || c == "$" || (i > 0 && (isDigit(c) || c == "."))
      if !ok { return nil }
    }
    return value
  }

  /// An event id or a label: `^[\w.:-]{1,64}$`.
  static func token(_ value: String?) -> String? {
    guard let value, (1...64).contains(value.unicodeScalars.count) else { return nil }
    for c in value.unicodeScalars where !(isLetter(c) || isDigit(c) || "_.:-".unicodeScalars.contains(c)) {
      return nil
    }
    return value
  }

  /// The type of a thrown error, e.g. `URLError` or `DecodingError`.
  static func name(of error: any Error) -> String { String(describing: type(of: error)) }

  private static func isLetter(_ c: Unicode.Scalar) -> Bool { ("a"..."z").contains(c) || ("A"..."Z").contains(c) }
  private static func isDigit(_ c: Unicode.Scalar) -> Bool { ("0"..."9").contains(c) }
}
