import SwiftUI

#if SWIFT_PACKAGE
  import IautiPlatform
#endif

#if os(iOS)
  import UIKit
#endif

/// The words the feedback prompt uses (a screenshot prompt asks like a shake). Defaults come from the SDK's string catalog in the app's
/// language (en, de, ro, ru); set any field to use your own text.
public struct FeedbackPromptStrings: Sendable {
  public var errorTitle = PlatformUIText.string("feedback.prompt.errorTitle")
  public var errorMessage = PlatformUIText.string("feedback.prompt.errorMessage")
  public var shakeTitle = PlatformUIText.string("feedback.prompt.shakeTitle")
  public var shakeMessage = PlatformUIText.string("feedback.prompt.shakeMessage")
  public var report = PlatformUIText.string("feedback.prompt.report")
  public var notNow = PlatformUIText.string("feedback.prompt.notNow")

  public init() {}

  public func title(for prompt: FeedbackPrompt) -> String {
    prompt.trigger == .error ? errorTitle : shakeTitle
  }

  public func message(for prompt: FeedbackPrompt) -> String {
    prompt.trigger == .error ? errorMessage : shakeMessage
  }
}

extension View {
  /// Handles feedback prompts (spec §9.1). For `action: ask` it asks "Something went wrong —
  /// report it?" after an error and "Report a problem?" after a shake or a screenshot, and opens
  /// `PlatformFeedbackForm` on "Report"; for `action: form` it opens the form straight away. The
  /// form starts on the prompt's kind, shows a screenshot captured when the trigger fired
  /// (`screenshot: attach`) with a button to remove it, and the user's trigger switches. The report
  /// carries the prompt (`trigger`, `error.name`, `sentry.event`); "Not now" or closing the form
  /// forgets it.
  ///
  /// While this view is on screen it watches the prompt, so installed `ShakeSource` and
  /// `ScreenshotSource` plugins listen; on iOS it also detects shakes itself (UIKit motion events)
  /// and system screenshots (`userDidTakeScreenshotNotification`), and installs
  /// `PlatformScreenshot.Capture` unless a plugin provides a `ScreenCapture`. Errors come from
  /// `ops.feedback.reportError` or `SentryPlugin(promptOnError:)`.
  public func platformFeedbackPrompt(
    _ ops: IautiPlatform, strings: FeedbackPromptStrings = .init(), form: FeedbackFormStrings = .init()
  ) -> some View {
    modifier(FeedbackPromptModifier(ops: ops, strings: strings, form: form))
  }
}

struct FeedbackPromptModifier: ViewModifier {
  @ObservedObject var ops: IautiPlatform
  let strings: FeedbackPromptStrings
  let form: FeedbackFormStrings
  @State private var showForm = false
  @State private var reporting = false
  @State private var formPrompt: FeedbackPrompt?
  @State private var watch: PlatformSubscription?

  private var asking: FeedbackPrompt? {
    guard !showForm, !reporting, let prompt = ops.state.feedbackPrompt, prompt.action == .ask else { return nil }
    return prompt
  }

  private func open(_ prompt: FeedbackPrompt) {
    formPrompt = prompt
    showForm = true
  }

  func body(content: Content) -> some View {
    content
      #if os(iOS)
        .background(ShakeDetector { ops.feedback.shake() }.frame(width: 0, height: 0).accessibilityHidden(true))
        .onReceive(NotificationCenter.default.publisher(for: UIApplication.userDidTakeScreenshotNotification)) { _ in
          ops.feedback.screenshotTaken()
        }
      #endif
      .onAppear {
        ops.feedback.installDefaultScreenCapture(PlatformScreenshot.Capture())
        if watch == nil { watch = ops.feedback.onPrompt { _ in } }
      }
      .onDisappear {
        watch?.cancel()
        watch = nil
      }
      .onChange(of: ops.state.feedbackPrompt) { prompt in
        // `form`: no question, straight to the form (its screenshot, if any, was taken already).
        if let prompt, prompt.action == .form, !showForm, !reporting { open(prompt) }
      }
      .alert(
        asking.map(strings.title(for:)) ?? "",
        // The buttons decide: "Report" keeps the prompt for the report, "Not now" forgets it.
        isPresented: Binding(get: { asking != nil }, set: { _ in }),
        presenting: asking,
        actions: { prompt in
          Button(strings.report) {
            if prompt.screenshotMode != .offer {
              open(prompt)
              return
            }
            reporting = true
            // Let the alert go first, so the form's screenshot shows the app, not the alert.
            Task { @MainActor in
              try? await Task.sleep(nanoseconds: 350_000_000)
              open(prompt)
              reporting = false
            }
          }
          .accessibilityIdentifier("platform-feedback-prompt-report")
          Button(strings.notNow, role: .cancel) { ops.feedback.dismissPrompt() }
        },
        message: { prompt in Text(strings.message(for: prompt)) }
      )
      .platformFeedback(ops, isPresented: $showForm, prompt: formPrompt, strings: form)
      .onChange(of: showForm) { open in
        // Closed without sending: forget the prompt (a sent report already cleared it).
        if !open {
          formPrompt = nil
          ops.feedback.dismissPrompt()
        }
      }
  }
}

#if os(iOS)
  /// Detects shakes with UIKit motion events: a hidden view controller that is first responder
  /// while nothing else is. With UIKit only, use `PlatformShakeWindow` instead.
  struct ShakeDetector: UIViewControllerRepresentable {
    let onShake: @MainActor () -> Void

    func makeUIViewController(context: Context) -> ShakeViewController { ShakeViewController(onShake: onShake) }
    func updateUIViewController(_ controller: ShakeViewController, context: Context) { controller.onShake = onShake }
  }

  final class ShakeViewController: UIViewController {
    var onShake: @MainActor () -> Void

    init(onShake: @escaping @MainActor () -> Void) {
      self.onShake = onShake
      super.init(nibName: nil, bundle: nil)
    }

    required init?(coder: NSCoder) { nil }

    override var canBecomeFirstResponder: Bool { true }

    override func viewDidAppear(_ animated: Bool) {
      super.viewDidAppear(animated)
      becomeFirstResponder()
    }

    override func motionEnded(_ motion: UIEvent.EventSubtype, with event: UIEvent?) {
      if motion == .motionShake { onShake() }
      super.motionEnded(motion, with: event)
    }
  }

  /// A window that passes shakes to `ops.feedback.shake()`, for UIKit apps:
  ///
  /// ```swift
  /// let window = PlatformShakeWindow(windowScene: scene)
  /// window.platform = ops
  /// ```
  open class PlatformShakeWindow: UIWindow {
    public weak var platform: IautiPlatform?

    open override func motionEnded(_ motion: UIEvent.EventSubtype, with event: UIEvent?) {
      if motion == .motionShake { platform?.feedback.shake() }
      super.motionEnded(motion, with: event)
    }
  }
#endif
