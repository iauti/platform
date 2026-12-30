import Foundation

#if canImport(UIKit) && !os(watchOS)
  import UIKit
#elseif canImport(AppKit)
  import AppKit
#endif

/// An update reminder sent by push (spec §13): what a tap should open.
///
/// ```swift
/// func userNotificationCenter(_ c: UNUserNotificationCenter, didReceive r: UNNotificationResponse) async {
///   if await UpdateNotification.open(userInfo: r.notification.request.content.userInfo, platform: platform) { return }
///   // … your own notifications
/// }
/// ```
public struct UpdateNotification: Sendable, Hashable {
  public var target: String?
  public var storeUrl: String?

  public init(target: String? = nil, storeUrl: String? = nil) {
    self.target = target
    self.storeUrl = storeUrl
  }

  /// The reminder in a notification payload, or nil when it is not one. Looks for `iauti` at the
  /// top, then under `data`; a JSON string is parsed.
  public static func parse(_ payload: JSONValue) -> UpdateNotification? {
    guard payload.isObject else { return nil }
    var raw = payload["iauti"]
    if raw == nil, let data = payload["data"], data.isObject { raw = data["iauti"] }
    if let text = raw?.stringValue { raw = JSONValue.parse(text) }
    guard let p = raw, p.isObject, p["type"]?.stringValue == "update" else { return nil }
    var out = UpdateNotification()
    if let t = p["target"]?.stringValue, !t.isEmpty { out.target = t }
    if let u = p["storeUrl"]?.stringValue, isStoreURL(u) { out.storeUrl = u }
    return out
  }

  /// `userInfo` of a delivered notification (`UNNotificationContent.userInfo`).
  public static func parse(userInfo: [AnyHashable: Any]) -> UpdateNotification? {
    var object: [String: Any] = [:]
    for (key, value) in userInfo { if let k = key as? String { object[k] = value } }
    guard JSONSerialization.isValidJSONObject(object),
      let data = try? JSONSerialization.data(withJSONObject: object),
      let json = JSONValue.parse(data)
    else { return nil }
    return parse(json)
  }

  static func isStoreURL(_ s: String) -> Bool {
    let lower = s.lowercased()
    return lower.hasPrefix("https:") || lower.hasPrefix("itms-apps:") || lower.hasPrefix("market:")
  }

  #if (canImport(UIKit) && !os(watchOS)) || canImport(AppKit)
    /// Opens the store for a tapped update reminder (`fallback`: your App Store page, used when the
    /// payload has no link). Returns false for any other notification.
    @MainActor
    @discardableResult
    public static func open(userInfo: [AnyHashable: Any], fallback: URL? = nil) -> Bool {
      guard let update = parse(userInfo: userInfo) else { return false }
      if let url = update.storeUrl.flatMap(URL.init(string:)) ?? fallback { openURL(url) }
      return true
    }

    /// Like `open(userInfo:fallback:)`; without a link in the payload or a `fallback` it opens this
    /// app's own store page, looked up by bundle id (`platform.updates.resolveStoreURL()`).
    @MainActor
    @discardableResult
    public static func open(userInfo: [AnyHashable: Any], fallback: URL? = nil, platform: IautiPlatform) async -> Bool {
      guard let update = parse(userInfo: userInfo) else { return false }
      var url = update.storeUrl.flatMap(URL.init(string:)) ?? fallback
      if url == nil { url = await platform.updates.resolveStoreURL() }
      if let url { openURL(url) }
      return true
    }

    @MainActor
    private static func openURL(_ url: URL) {
      #if canImport(UIKit) && !os(watchOS)
        UIApplication.shared.open(url)
      #else
        NSWorkspace.shared.open(url)
      #endif
    }
  #endif
}
