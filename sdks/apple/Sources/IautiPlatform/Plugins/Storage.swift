import Foundation

/// Stores SDK state in `UserDefaults` (the standard suite, or an app group suite).
public final class UserDefaultsStorage: KeyValueStorage, PlatformPlugin, @unchecked Sendable {
  // UserDefaults is thread-safe; it is not marked Sendable on every SDK we support.
  private let defaults: UserDefaults

  public init(suiteName: String? = nil) {
    defaults = suiteName.flatMap(UserDefaults.init(suiteName:)) ?? .standard
  }

  public func get(_ key: String) -> String? { defaults.string(forKey: key) }
  public func set(_ key: String, _ value: String) { defaults.set(value, forKey: key) }
  public func remove(_ key: String) { defaults.removeObject(forKey: key) }

  public func asPlugin() -> Plugin { Plugin(name: "user-defaults-storage", storage: self) }
}

/// Keeps SDK state in memory only. For tests and previews.
public final class MemoryStorage: KeyValueStorage, PlatformPlugin, @unchecked Sendable {
  private let lock = NSLock()
  private var values: [String: String]

  public init(_ values: [String: String] = [:]) { self.values = values }

  public func get(_ key: String) -> String? {
    lock.lock()
    defer { lock.unlock() }
    return values[key]
  }

  public func set(_ key: String, _ value: String) {
    lock.lock()
    values[key] = value
    lock.unlock()
  }

  public func remove(_ key: String) {
    lock.lock()
    values[key] = nil
    lock.unlock()
  }

  /// Every stored key and value.
  public var snapshot: [String: String] {
    lock.lock()
    defer { lock.unlock() }
    return values
  }

  public func asPlugin() -> Plugin { Plugin(name: "memory-storage", storage: self) }
}
