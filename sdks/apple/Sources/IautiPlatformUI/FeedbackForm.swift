import SwiftUI

#if SWIFT_PACKAGE
  import IautiPlatform
#endif

#if canImport(UIKit)
  import UIKit
#endif
#if canImport(AppKit) && !targetEnvironment(macCatalyst)
  import AppKit
#endif

/// The words the feedback form uses. Defaults come from the SDK's string catalog in the app's
/// language (en, de, ro, ru); set any field to use your own text.
public struct FeedbackFormStrings: Sendable {
  public var title = PlatformUIText.string("feedback.form.title")
  public var kindLabel = PlatformUIText.string("feedback.form.kind")
  public var bug = PlatformUIText.string("feedback.form.bug")
  public var idea = PlatformUIText.string("feedback.form.idea")
  public var question = PlatformUIText.string("feedback.form.question")
  public var praise = PlatformUIText.string("feedback.form.praise")
  public var messagePlaceholder = PlatformUIText.string("feedback.form.messagePlaceholder")
  public var email = PlatformUIText.string("feedback.form.email")
  public var emailOptional = PlatformUIText.string("feedback.form.emailOptional")
  public var attachScreenshot = PlatformUIText.string("feedback.form.attachScreenshot")
  public var removeScreenshot = PlatformUIText.string("feedback.form.removeScreenshot")
  public var switchShake = PlatformUIText.string("feedback.form.switchShake")
  public var switchScreenshot = PlatformUIText.string("feedback.form.switchScreenshot")
  public var switchError = PlatformUIText.string("feedback.form.switchError")
  public var switchHint = PlatformUIText.string("feedback.form.switchHint")
  public var alsoSent = PlatformUIText.string("feedback.form.alsoSent")
  public var send = PlatformUIText.string("feedback.form.send")
  public var cancel = PlatformUIText.string("feedback.form.cancel")
  public var sent = PlatformUIText.string("feedback.form.sent")
  public var queued = PlatformUIText.string("feedback.form.queued")
  public var errorEmpty = PlatformUIText.string("feedback.form.errorEmpty")
  public var errorTooLong = PlatformUIText.string("feedback.form.errorTooLong")
  public var errorEmailRequired = PlatformUIText.string("feedback.form.errorEmailRequired")
  public var errorInvalidEmail = PlatformUIText.string("feedback.form.errorInvalidEmail")
  public var errorNoSink = PlatformUIText.string("feedback.form.errorNoSink")

  public init() {}

  public func label(for kind: FeedbackKind) -> String {
    switch kind {
    case .bug: bug
    case .idea: idea
    case .question: question
    case .praise: praise
    }
  }

  /// The label of the user's switch for a trigger ("Shake to report a problem").
  public func switchLabel(for trigger: FeedbackTrigger) -> String {
    switch trigger {
    case .shake: switchShake
    case .screenshot: switchScreenshot
    case .error: switchError
    }
  }

  public func message(for error: FeedbackValidationError) -> String {
    switch error {
    case .empty: errorEmpty
    case .tooLong: errorTooLong
    case .emailRequired: errorEmailRequired
    case .invalidEmail: errorInvalidEmail
    case .noSink: errorNoSink
    }
  }
}

/// A ready-made feedback form (spec §9): kind, message, email as the manifest asks for it, an
/// optional screenshot (shown as a thumbnail the user can remove), the user's trigger switches
/// ("Shake to report a problem", spec §9.1), and everything else that will be sent, shown before
/// sending.
///
/// Capture the screenshot before you present the form (`PlatformScreenshot.capture()`), or use
/// `.platformFeedback(ops, isPresented:)`, which does both. Sending goes through
/// `ops.feedback.submit`, so the offline queue and every installed sink apply.
public struct PlatformFeedbackForm: View {
  @ObservedObject private var ops: IautiPlatform
  private let screenshot: Attachment?
  private let strings: FeedbackFormStrings
  private let onDone: (SubmitResult) -> Void

  @State private var kind: FeedbackKind?
  @State private var message = ""
  @State private var email = ""
  @State private var attach = true
  @State private var preview: FeedbackReport?
  @State private var error: FeedbackValidationError?
  @State private var sending = false
  @State private var done: SubmitResult?

  /// - Parameters:
  ///   - screenshot: attached (the user can remove it) when the manifest allows screenshots.
  ///   - kind: the kind the form starts on, e.g. the prompt's `kind`.
  ///   - onDone: called after the report was sent or queued (not for invalid drafts).
  public init(
    ops: IautiPlatform, screenshot: Attachment? = nil, kind: FeedbackKind? = nil,
    strings: FeedbackFormStrings = .init(), onDone: @escaping (SubmitResult) -> Void = { _ in }
  ) {
    self.ops = ops
    self.screenshot = screenshot
    self.strings = strings
    self.onDone = onDone
    _kind = State(initialValue: kind)
  }

  private var config: FeedbackConfig { ops.feedback.config }
  private var kinds: [FeedbackKind] { config.kinds.isEmpty ? [.bug] : config.kinds }
  private var selectedKind: FeedbackKind { kind.flatMap { kinds.contains($0) ? $0 : nil } ?? kinds[0] }
  private var offersScreenshot: Bool { screenshot != nil && config.screenshot }

  private var draft: FeedbackDraft {
    FeedbackDraft(
      kind: selectedKind, message: message, email: config.email == .hidden ? nil : email,
      attachments: offersScreenshot && attach ? [screenshot].compactMap { $0 } : [])
  }

  public var body: some View {
    Form {
      if kinds.count > 1 {
        Picker(strings.kindLabel, selection: Binding(get: { selectedKind }, set: { kind = $0 })) {
          ForEach(kinds, id: \.self) { Text(strings.label(for: $0)).tag($0) }
        }
        .accessibilityIdentifier("platform-feedback-kind")
      }

      Section {
        messageField
        if config.email != .hidden {
          emailField
        }
      }

      if offersScreenshot, let screenshot {
        Section {
          if attach {
            if let image = Self.image(screenshot) {
              image.resizable().scaledToFit().frame(maxHeight: 180).frame(maxWidth: .infinity)
                .accessibilityIdentifier("platform-feedback-screenshot-image")
            }
            Button(strings.removeScreenshot) { attach = false }
              .foregroundColor(.red)
              .accessibilityIdentifier("platform-feedback-screenshot-remove")
          } else {
            Button(strings.attachScreenshot) { attach = true }
              .accessibilityIdentifier("platform-feedback-screenshot")
          }
        }
      }

      if !ops.state.feedbackSwitches.isEmpty {
        Section(footer: Text(strings.switchHint)) {
          ForEach(ops.state.feedbackSwitches, id: \.trigger) { item in
            Toggle(
              strings.switchLabel(for: item.trigger),
              isOn: Binding(get: { item.on }, set: { ops.feedback.setTriggerEnabled(item.trigger, $0) })
            )
            .accessibilityIdentifier("platform-feedback-switch-\(item.trigger.rawValue)")
          }
        }
      }

      if let preview {
        Section(strings.alsoSent) {
          ForEach(preview.context.sorted(by: { $0.key < $1.key }), id: \.key) { line in
            Text(verbatim: "\(line.key): \(line.value)").font(.footnote)
          }
          Text(verbatim: Self.appLine(preview.app)).font(.footnote)
        }
      }

      Section {
        if let error {
          Text(strings.message(for: error)).foregroundColor(.red)
            .accessibilityIdentifier("platform-feedback-error")
        }
        if let done {
          Text(Self.isSent(done) ? strings.sent : strings.queued)
            .accessibilityIdentifier("platform-feedback-done")
        }
        Button(action: send) {
          Text(strings.send).frame(maxWidth: .infinity)
        }
        .disabled(sending || done != nil)
        .accessibilityIdentifier("platform-feedback-send")
      }
    }
    .navigationTitleIfAvailable(strings.title)
    .task(id: selectedKind) { preview = await ops.feedback.preview(draft) }
  }

  @ViewBuilder private var messageField: some View {
    #if os(tvOS)
      TextField(strings.messagePlaceholder, text: $message)
        .accessibilityIdentifier("platform-feedback-message")
    #else
      ZStack(alignment: .topLeading) {
        if message.isEmpty {
          Text(strings.messagePlaceholder).foregroundColor(.secondary).padding(.top, 8).padding(.leading, 4)
        }
        TextEditor(text: $message).frame(minHeight: 120)
          .accessibilityIdentifier("platform-feedback-message")
      }
    #endif
  }

  @ViewBuilder private var emailField: some View {
    let field = TextField(config.email == .required ? strings.email : strings.emailOptional, text: $email)
      .accessibilityIdentifier("platform-feedback-email")
    #if os(iOS) || os(visionOS)
      field.keyboardType(.emailAddress).textContentType(.emailAddress).textInputAutocapitalization(.never)
        .autocorrectionDisabled()
    #else
      field.autocorrectionDisabled()
    #endif
  }

  private func send() {
    error = nil
    sending = true
    let draft = self.draft
    Task {
      let result = await ops.feedback.submit(draft)
      sending = false
      if case .invalid(let reason) = result {
        error = reason
      } else {
        done = result
        onDone(result)
      }
    }
  }

  nonisolated static func isSent(_ result: SubmitResult) -> Bool {
    if case .sent = result { return true }
    return false
  }

  nonisolated static func appLine(_ app: FeedbackReport.App) -> String {
    var line = "\(app.id) \(app.version)"
    if let build = app.build { line += " (\(build))" }
    line += ", \(app.platform)"
    if let os = app.osVersion { line += " \(os)" }
    if let locale = app.locale { line += ", \(locale)" }
    return line
  }

  static func image(_ attachment: Attachment) -> Image? {
    guard let data = attachment.data else { return nil }
    #if canImport(UIKit)
      return UIImage(data: data).map(Image.init(uiImage:))
    #elseif canImport(AppKit)
      return NSImage(data: data).map(Image.init(nsImage:))
    #else
      return nil
    #endif
  }
}

extension View {
  @ViewBuilder
  fileprivate func navigationTitleIfAvailable(_ title: String) -> some View {
    #if os(macOS)
      self
    #else
      navigationTitle(title)
    #endif
  }

  /// Presents `PlatformFeedbackForm` in a sheet. Takes the screenshot of the current screen the
  /// moment `isPresented` turns true, before the sheet covers it. Closes after sending.
  ///
  /// With a `prompt` (spec §9.1), the form starts on its `kind` and follows its `screenshotMode`:
  /// `attach` uses the screenshot captured when the trigger fired, `off` attaches none.
  public func platformFeedback(
    _ ops: IautiPlatform, isPresented: Binding<Bool>, prompt: FeedbackPrompt? = nil,
    strings: FeedbackFormStrings = .init()
  ) -> some View {
    modifier(FeedbackSheetModifier(ops: ops, isPresented: isPresented, prompt: prompt, strings: strings))
  }
}

struct FeedbackSheetModifier: ViewModifier {
  let ops: IautiPlatform
  @Binding var isPresented: Bool
  let prompt: FeedbackPrompt?
  let strings: FeedbackFormStrings
  @State private var screenshot: Attachment?
  @State private var kind: FeedbackKind?
  @State private var showing = false

  private func takeScreenshot() -> Attachment? {
    guard ops.feedback.config.screenshot else { return nil }
    switch prompt?.screenshotMode {
    case .attach?: return prompt?.screenshot
    case .off?: return nil
    default: return PlatformScreenshot.capture()
    }
  }

  func body(content: Content) -> some View {
    content
      .onChange(of: isPresented) { wanted in
        if wanted {
          screenshot = takeScreenshot()
          kind = prompt?.kind
          showing = true
        } else {
          showing = false
        }
      }
      .sheet(isPresented: Binding(get: { showing }, set: { if !$0 { showing = false; isPresented = false } })) {
        NavigationView {
          PlatformFeedbackForm(ops: ops, screenshot: screenshot, kind: kind, strings: strings) { _ in
            Task { @MainActor in
              try? await Task.sleep(nanoseconds: 900_000_000)
              showing = false
              isPresented = false
            }
          }
          .toolbar {
            ToolbarItem(placement: .cancellationAction) {
              Button(strings.cancel) {
                showing = false
                isPresented = false
              }
            }
          }
        }
      }
  }
}

/// Captures the app's key window as a JPEG attachment for a feedback report.
public enum PlatformScreenshot {
  /// `capture()` as the runtime's `ScreenCapture`, for triggers with `screenshot: attach`.
  /// `.platformFeedbackPrompt` installs it when no plugin did.
  public struct Capture: ScreenCapture, PlatformPlugin {
    public init() {}
    @MainActor public func capture() -> Attachment? { PlatformScreenshot.capture() }
    public func asPlugin() -> Plugin { Plugin(name: "platform-screenshot", screenCapture: self) }
  }

  /// The key window as `screenshot.jpg`, or nil (tvOS, no window). Call it before presenting
  /// anything over the screen the user wants to report.
  @MainActor
  public static func capture(quality: CGFloat = 0.7) -> Attachment? {
    #if os(iOS) || os(visionOS)
      let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
      let windows = scenes.flatMap(\.windows)
      guard let window = windows.first(where: \.isKeyWindow) ?? windows.first else { return nil }
      let renderer = UIGraphicsImageRenderer(bounds: window.bounds)
      let image = renderer.image { _ in window.drawHierarchy(in: window.bounds, afterScreenUpdates: false) }
      return image.jpegData(compressionQuality: quality).map {
        Attachment(filename: "screenshot.jpg", contentType: "image/jpeg", data: $0)
      }
    #elseif os(macOS)
      guard let window = NSApplication.shared.keyWindow ?? NSApplication.shared.windows.first,
        let view = window.contentView, let rep = view.bitmapImageRepForCachingDisplay(in: view.bounds)
      else { return nil }
      view.cacheDisplay(in: view.bounds, to: rep)
      return rep.representation(using: .jpeg, properties: [.compressionFactor: quality]).map {
        Attachment(filename: "screenshot.jpg", contentType: "image/jpeg", data: $0)
      }
    #else
      return nil
    #endif
  }
}
