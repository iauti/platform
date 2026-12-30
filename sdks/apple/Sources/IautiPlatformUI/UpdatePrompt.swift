import SwiftUI

#if SWIFT_PACKAGE
  import IautiPlatform
#endif

/// The words the update prompt uses when the manifest gives none. Defaults come from the SDK's
/// string catalog in the app's language (en, de, ro, ru); set any field to use your own text.
public struct UpdatePromptStrings: Sendable {
  public var recommendedTitle = PlatformUIText.string("update.recommendedTitle")
  public var requiredTitle = PlatformUIText.string("update.requiredTitle")
  public var blockedTitle = PlatformUIText.string("update.blockedTitle")
  public var update = PlatformUIText.string("update.update")
  public var later = PlatformUIText.string("update.later")

  public init() {}
}

extension View {
  /// Shows the update decision (spec §6):
  ///
  /// - `recommended`, plain text: a system alert with Update and Later.
  /// - `recommended`, formatted text: a sheet with the rendered message.
  /// - `required` and `block`: a screen that cannot be dismissed, whatever the format.
  ///
  /// Later (or swiping the sheet away) calls `ops.updates.dismiss()`.
  public func platformUpdatePrompt(_ ops: IautiPlatform, strings: UpdatePromptStrings = .init()) -> some View {
    modifier(UpdatePromptModifier(ops: ops, strings: strings))
  }
}

struct UpdatePromptModifier: ViewModifier {
  @ObservedObject var ops: IautiPlatform
  let strings: UpdatePromptStrings
  @Environment(\.openURL) private var openURL
  /// Update was tapped on this prompt (spec §6.1 key): do not ask again until it changes or the
  /// app is launched again.
  @State private var handledKey: String?

  private var update: UpdateResult { ops.updates.current }
  private var format: TextFormat { update.format ?? .plain }
  private var recommended: Bool {
    ops.updates.shouldShowBanner && (handledKey == nil || handledKey != ops.updates.promptKey)
  }
  private var mandatory: Bool { update.outcome == .required || update.outcome == .block }

  private var content: UpdateContent {
    let text = ops.updates.text
    let title =
      text?.title
      ?? (update.outcome == .block
        ? strings.blockedTitle : update.outcome == .required ? strings.requiredTitle : strings.recommendedTitle)
    return UpdateContent(
      title: title, body: text?.body, format: format, action: text?.action ?? strings.update,
      later: mandatory ? nil : strings.later)
  }

  private func openStore() {
    if update.outcome == .recommended { handledKey = ops.updates.promptKey }
    // The rule's link, then the manifest's storeUrl, then the page a store lookup knows; with
    // none of them, look the app up by bundle id now.
    if let url = update.url.flatMap(URL.init(string:)) ?? ops.updates.storeURL {
      openURL(url)
      return
    }
    let ops = ops
    let openURL = openURL
    Task { @MainActor in
      if let url = await ops.updates.resolveStoreURL() { openURL(url) }
    }
  }

  func body(content view: Content) -> some View {
    view
      .alert(
        content.title,
        isPresented: .constant(recommended && format == .plain),
        actions: {
          Button(content.action) { openStore() }
          Button(strings.later, role: .cancel) { ops.updates.dismiss() }
        },
        message: { content.body.map { Text(verbatim: $0) } }
      )
      .sheet(isPresented: swipeIsLater(recommended && format == .markdown)) {
        UpdateSheet(content: content, onUpdate: openStore, onLater: { ops.updates.dismiss() })
      }
      .mandatoryCover(isPresented: mandatory) {
        UpdateSheet(content: content, onUpdate: openStore, onLater: nil)
          .interactiveDismissDisabled()
      }
  }

  /// Presented while `shown`; swiping the sheet away counts as Later.
  private func swipeIsLater(_ shown: Bool) -> Binding<Bool> {
    Binding(get: { shown }, set: { if !$0, shown { ops.updates.dismiss() } })
  }
}

struct UpdateContent {
  let title: String
  let body: String?
  let format: TextFormat
  let action: String
  let later: String?
}

/// The prompt's own screen: title, message and buttons. Also used for `required` and `block`.
struct UpdateSheet: View {
  let content: UpdateContent
  let onUpdate: () -> Void
  let onLater: (() -> Void)?

  init(content: UpdateContent, onUpdate: @escaping () -> Void, onLater: (() -> Void)?) {
    self.content = content
    self.onUpdate = onUpdate
    self.onLater = onLater
  }

  var body: some View {
    VStack(alignment: .leading, spacing: 16) {
      Text(content.title).font(.title2.bold())
      if let body = content.body {
        ScrollView {
          PlatformText(body, format: content.format)
            .frame(maxWidth: .infinity, alignment: .leading)
        }
      }
      Spacer(minLength: 0)
      Button(action: onUpdate) {
        Text(content.action).frame(maxWidth: .infinity)
      }
      .buttonStyle(.borderedProminent)
      .controlSize(.large)
      if let later = content.later, let onLater {
        Button(later, action: onLater).frame(maxWidth: .infinity)
      }
    }
    .padding(24)
  }
}

extension View {
  /// Full screen on iOS and tvOS, a sheet on macOS (which has no full-screen cover).
  @ViewBuilder
  func mandatoryCover(isPresented: Bool, @ViewBuilder content: @escaping () -> some View) -> some View {
    #if os(iOS) || os(tvOS)
      fullScreenCover(isPresented: .constant(isPresented), content: content)
    #else
      sheet(isPresented: .constant(isPresented), content: content)
    #endif
  }
}
