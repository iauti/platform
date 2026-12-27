import Foundation

/// The SDK's own UI text, from `Resources/Localizable.xcstrings` (en, de, ro, ru). The string
/// structs (`FeedbackFormStrings`, …) take their defaults from here; set a field to override it.
enum PlatformUIText {
  /// The bundle that holds the catalog: the package's resource bundle with Swift Package Manager,
  /// `IautiPlatformUI.bundle` (the podspec's resource bundle) with CocoaPods.
  static var bundle: Bundle {
    #if SWIFT_PACKAGE
      return .module
    #else
      let host = Bundle(for: BundleToken.self)
      if let url = host.url(forResource: "IautiPlatformUI", withExtension: "bundle"), let bundle = Bundle(url: url) {
        return bundle
      }
      return host
    #endif
  }

  /// The text for `key` in the language the system picks for the app.
  static func string(_ key: String.LocalizationValue) -> String {
    String(localized: key, table: "Localizable", bundle: bundle)
  }
}

private final class BundleToken {}
