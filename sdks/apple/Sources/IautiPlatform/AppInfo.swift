import Foundation

/// What the app knows about itself. Built from the bundle and the device by `AppInfo.current(app:)`;
/// every field can be overridden.
public struct AppInfo: Sendable, Hashable {
  /// The IAUTI Platform app id (`suitcase`).
  public var app: String
  public var bundleId: String?
  /// `ios`, `macos`, `tvos`, …
  public var platform: String
  /// Marketing version, `CFBundleShortVersionString`.
  public var version: String
  /// `CFBundleVersion` when it is an integer.
  public var build: Int?
  public var osVersion: String?
  /// ISO 3166-1 alpha-2, upper case.
  public var region: String?
  /// BCP 47, `de-AT`.
  public var locale: String?
  /// `appstore`, `testflight`, `dev`, … See `AppInfo.detectInstallSource()`.
  public var installSource: String?

  public init(
    app: String, bundleId: String? = nil, platform: String = AppInfo.currentPlatform,
    version: String, build: Int? = nil, osVersion: String? = nil, region: String? = nil,
    locale: String? = nil, installSource: String? = nil
  ) {
    self.app = app
    self.bundleId = bundleId
    self.platform = platform
    self.version = version
    self.build = build
    self.osVersion = osVersion
    self.region = region
    self.locale = locale
    self.installSource = installSource
  }

  /// Reads the main bundle, `ProcessInfo` and `Locale`.
  public static func current(app: String, bundle: Bundle = .main) -> AppInfo {
    let info = bundle.infoDictionary ?? [:]
    return AppInfo(
      app: app,
      bundleId: bundle.bundleIdentifier,
      platform: currentPlatform,
      version: info["CFBundleShortVersionString"] as? String ?? "0.0.0",
      build: (info["CFBundleVersion"] as? String).flatMap { Int($0) },
      osVersion: currentOSVersion,
      region: currentRegion,
      locale: currentLocale,
      installSource: detectInstallSource(bundle: bundle))
  }

  public static var currentPlatform: String {
    #if targetEnvironment(macCatalyst)
      return "macos"
    #elseif os(iOS)
      return "ios"
    #elseif os(macOS)
      return "macos"
    #elseif os(tvOS)
      return "tvos"
    #elseif os(watchOS)
      return "watchos"
    #elseif os(visionOS)
      return "visionos"
    #else
      return "unknown"
    #endif
  }

  static var currentOSVersion: String {
    let v = ProcessInfo.processInfo.operatingSystemVersion
    return v.patchVersion > 0
      ? "\(v.majorVersion).\(v.minorVersion).\(v.patchVersion)" : "\(v.majorVersion).\(v.minorVersion)"
  }

  static var currentRegion: String? {
    if #available(iOS 16, macOS 13, tvOS 16, watchOS 9, *) {
      return Locale.current.region?.identifier.uppercased()
    }
    return Locale.current.regionCode?.uppercased()
  }

  static var currentLocale: String? {
    Locale.preferredLanguages.first ?? Locale.current.identifier.replacingOccurrences(of: "_", with: "-")
  }

  /// A heuristic, not a guarantee: `dev` for DEBUG builds and the simulator, `testflight` when the
  /// App Store receipt is a sandbox receipt, otherwise `appstore`. Override `installSource` when
  /// you know better (enterprise, Mac direct downloads).
  public static func detectInstallSource(bundle: Bundle = .main) -> String {
    #if DEBUG || targetEnvironment(simulator)
      return "dev"
    #else
      if bundle.appStoreReceiptURL?.lastPathComponent == "sandboxReceipt" { return "testflight" }
      return "appstore"
    #endif
  }
}

#if canImport(StoreKit)
  import StoreKit
#endif

extension AppInfo {
  /// Asks StoreKit where this build came from: `dev` (Xcode, DEBUG, simulator), `testflight`
  /// (sandbox: TestFlight and App Review) or `appstore` (production). `nil` when StoreKit cannot
  /// tell (iOS 15, macOS 12, Developer ID Mac apps, no App Store account): keep the heuristic.
  /// The runtime calls it in the background after `start()` when you did not pass `info`.
  public static func resolveInstallSource() async -> String? {
    #if DEBUG || targetEnvironment(simulator)
      return "dev"
    #elseif canImport(StoreKit) && !os(watchOS)
      guard #available(iOS 16, macOS 13, tvOS 16, visionOS 1, *) else { return nil }
      guard let result = try? await AppTransaction.shared else { return nil }
      let environment: AppStore.Environment
      switch result {
      case .verified(let t): environment = t.environment
      case .unverified(let t, _): environment = t.environment
      }
      return installSource(for: environment)
    #else
      return nil
    #endif
  }

  #if canImport(StoreKit) && !os(watchOS)
    @available(iOS 16, macOS 13, tvOS 16, visionOS 1, *)
    static func installSource(for environment: AppStore.Environment) -> String? {
      switch environment {
      case .production: "appstore"
      case .sandbox: "testflight"
      case .xcode: "dev"
      default: nil
      }
    }
  #endif
}
