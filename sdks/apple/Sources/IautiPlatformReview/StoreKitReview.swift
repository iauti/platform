import StoreKit

#if SWIFT_PACKAGE
  import IautiPlatform
#endif

#if canImport(UIKit)
  import UIKit
#endif
#if canImport(AppKit)
  import AppKit
#endif

/// Shows the App Store review prompt through StoreKit.
///
/// iOS 16+ and macOS 13+ use `AppStore.requestReview(in:)`; iOS 15 uses
/// `SKStoreReviewController.requestReview(in:)` and macOS 12 `SKStoreReviewController.requestReview()`.
/// tvOS has no review prompt, so this is a no-op there. The system decides whether the prompt
/// actually appears (at most three times a year per app).
public struct StoreKitReview: ReviewPresenter, PlatformPlugin {
  public init() {}

  public func requestReview() async {
    await MainActor.run { Self.present() }
  }

  @MainActor
  private static func present() {
    #if os(iOS) || os(visionOS)
      let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
      guard let scene = scenes.first(where: { $0.activationState == .foregroundActive }) ?? scenes.first else {
        return
      }
      if #available(iOS 16, visionOS 1, *) {
        AppStore.requestReview(in: scene)
      } else {
        #if os(iOS)
          SKStoreReviewController.requestReview(in: scene)
        #endif
      }
    #elseif os(macOS)
      if #available(macOS 13, *) {
        guard let controller = NSApplication.shared.keyWindow?.contentViewController
          ?? NSApplication.shared.windows.first?.contentViewController
        else { return }
        AppStore.requestReview(in: controller)
      } else {
        SKStoreReviewController.requestReview()
      }
    #endif
  }

  public func asPlugin() -> Plugin { Plugin(name: "storekit-review", reviewPresenter: self) }
}
