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
  /// Shown under the SDK's own title when the manifest gives no title and no body (spec §6.0).
  public var recommendedBody = PlatformUIText.string("update.recommendedBody")
  public var requiredBody = PlatformUIText.string("update.requiredBody")
  public var blockedBody = PlatformUIText.string("update.blockedBody")
  public var update = PlatformUIText.string("update.update")
  public var later = PlatformUIText.string("update.later")

  public init() {}
}

extension View {
  /// Shows the update decision (spec §6):
  ///
  /// - `recommended`, plain text: a system alert with Update and Later.
  /// - `recommended`, formatted text or an image: a sheet with the rendered message.
  /// - `required` and `block`: a screen that cannot be dismissed, whatever the format.
  ///
  /// The screen (spec §6.0): an optional image above the title (the manifest's `image`, else
  /// `image`), the title, the message and the buttons. With no title and no body in the manifest,
  /// the SDK's own title and body for the outcome say why.
  ///
  /// Later (or swiping the sheet away) calls `ops.updates.dismiss()`.
  public func platformUpdatePrompt(
    _ ops: IautiPlatform, strings: UpdatePromptStrings = .init(), image: Image? = nil
  ) -> some View {
    modifier(UpdatePromptModifier(ops: ops, strings: strings, image: image))
  }
}

struct UpdatePromptModifier: ViewModifier {
  @ObservedObject var ops: IautiPlatform
  let strings: UpdatePromptStrings
  /// The app's own image, for when the manifest sets none.
  let image: Image?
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
    UpdateContent(
      outcome: update.outcome, text: ops.updates.text, format: format, strings: strings,
      imageURL: update.image, appImage: image)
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
        isPresented: .constant(recommended && format == .plain && !content.hasImage),
        actions: {
          Button(content.action) { openStore() }
          Button(strings.later, role: .cancel) { ops.updates.dismiss() }
        },
        message: { content.body.map { Text(verbatim: $0) } }
      )
      .sheet(isPresented: swipeIsLater(recommended && (format == .markdown || content.hasImage))) {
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
  /// The manifest's image (spec §6.0); wins over `appImage`.
  var imageURL: URL? = nil
  /// The image the app passes in code.
  var appImage: Image? = nil
  let title: String
  let body: String?
  let format: TextFormat
  let action: String
  let later: String?

  var hasImage: Bool { imageURL != nil || appImage != nil }
}

extension UpdateContent {
  /// What one prompt shows (spec §6.0). With neither a title nor a body in the manifest, the SDK's
  /// own title and body for the outcome (plain text); a manifest title alone shows no body; a
  /// manifest body keeps its format.
  init(
    outcome: Outcome, text: TextEntry?, format: TextFormat, strings: UpdatePromptStrings,
    imageURL: String? = nil, appImage: Image? = nil
  ) {
    let title = text?.title.flatMap { $0.isEmpty ? nil : $0 }
    let body = text?.body.flatMap { $0.isEmpty ? nil : $0 }
    let (ownTitle, ownBody) =
      switch outcome {
      case .block: (strings.blockedTitle, strings.blockedBody)
      case .required: (strings.requiredTitle, strings.requiredBody)
      default: (strings.recommendedTitle, strings.recommendedBody)
      }
    let mandatory = outcome == .required || outcome == .block
    self.init(
      imageURL: imageURL.flatMap(URL.init(string:)), appImage: appImage,
      title: title ?? ownTitle, body: body ?? (title == nil ? ownBody : nil),
      format: body != nil ? format : .plain, action: text?.action ?? strings.update,
      later: mandatory ? nil : strings.later)
  }
}

/// The prompt's own screen: image, title, message and buttons. Also used for `required` and `block`.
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
      PromptImage(url: content.imageURL, image: content.appImage)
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

/// The image above the title (spec §6.0): fitted, at most 180 points high, centred, hidden from
/// screen readers. A URL loads in the background; until it has loaded, or when it fails, nothing
/// shows and the prompt never waits for it.
struct PromptImage: View {
  let url: URL?
  let image: Image?

  var body: some View {
    if let url {
      AsyncImage(url: url) { phase in
        if case .success(let loaded) = phase { fitted(loaded) }
      }
    } else if let image {
      fitted(image)
    }
  }

  private func fitted(_ image: Image) -> some View {
    image.resizable().scaledToFit()
      .frame(maxHeight: 180)
      .frame(maxWidth: .infinity)
      .accessibilityHidden(true)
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
