import SwiftUI

#if SWIFT_PACKAGE
  import IautiPlatform
#endif

extension View {
  /// Shows the active notices (spec §7):
  ///
  /// - `banner`: cards above the content, with a close button when the notice is dismissible.
  /// - `sheet`, plain text, dismissible: a system alert.
  /// - `sheet`, formatted text or not dismissible: a sheet with the rendered message.
  ///
  /// A notice's button opens its `url`. Closing a dismissible notice hides it for good.
  ///
  /// - Parameter close: the close button's text and accessibility label; nil uses the SDK's own
  ///   ("Close" in the app's language).
  public func platformNotices(_ ops: IautiPlatform, close: String? = nil) -> some View {
    modifier(NoticesModifier(ops: ops, close: close ?? PlatformUIText.string("notices.close")))
  }
}

struct NoticesModifier: ViewModifier {
  @ObservedObject var ops: IautiPlatform
  let close: String

  private var banners: [Notice] { ops.notices.active.filter { $0.style == .banner } }
  /// One sheet at a time, in manifest order.
  private var sheet: Notice? { ops.notices.active.first { $0.style == .sheet } }
  private var alertNotice: Notice? { sheet.flatMap { $0.format == .plain && $0.dismissible ? $0 : nil } }
  private var sheetNotice: Notice? { sheet.flatMap { $0.format == .plain && $0.dismissible ? nil : $0 } }

  func body(content: Content) -> some View {
    content
      .safeAreaInset(edge: .top, spacing: 0) {
        if !banners.isEmpty {
          VStack(spacing: 8) {
            ForEach(banners) { notice in
              NoticeBanner(notice: notice, text: ops.notices.text(for: notice), close: close) {
                ops.notices.dismiss(notice.id)
              }
            }
          }
          .padding(.horizontal)
          .padding(.vertical, 8)
        }
      }
      .alert(
        alertNotice.flatMap { ops.notices.text(for: $0)?.title } ?? "",
        isPresented: .constant(alertNotice != nil),
        presenting: alertNotice,
        actions: { notice in
          if let url = notice.url.flatMap(URL.init(string:)), let action = ops.notices.text(for: notice)?.action {
            Link(action, destination: url)
          }
          Button(close, role: .cancel) { ops.notices.dismiss(notice.id) }
        },
        message: { notice in
          ops.notices.text(for: notice)?.body.map { Text(verbatim: $0) }
        }
      )
      .sheet(
        item: Binding(
          get: { sheetNotice },
          set: { if $0 == nil, let n = sheetNotice, n.dismissible { ops.notices.dismiss(n.id) } }
        )
      ) { notice in
        NoticeSheet(notice: notice, text: ops.notices.text(for: notice), close: close) {
          ops.notices.dismiss(notice.id)
        }
        .interactiveDismissDisabled(!notice.dismissible)
      }
  }
}

struct NoticeBanner: View {
  let notice: Notice
  let text: TextEntry?
  let close: String
  let onClose: () -> Void

  var body: some View {
    HStack(alignment: .top, spacing: 12) {
      VStack(alignment: .leading, spacing: 4) {
        if let title = text?.title { Text(title).font(.headline) }
        if let body = text?.body { PlatformText(body, format: notice.format).font(.subheadline) }
        if let url = notice.url.flatMap(URL.init(string:)), let action = text?.action {
          Link(action, destination: url).font(.subheadline.weight(.semibold))
        }
      }
      .frame(maxWidth: .infinity, alignment: .leading)
      if notice.dismissible {
        Button(action: onClose) { Image(systemName: "xmark") }
          .closeButtonStyle()
          .accessibilityLabel(close)
      }
    }
    .padding(12)
    .background(.thinMaterial, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
  }
}

struct NoticeSheet: View {
  let notice: Notice
  let text: TextEntry?
  let close: String
  let onClose: () -> Void

  var body: some View {
    VStack(alignment: .leading, spacing: 16) {
      if let title = text?.title { Text(title).font(.title2.bold()) }
      if let body = text?.body {
        ScrollView {
          PlatformText(body, format: notice.format).frame(maxWidth: .infinity, alignment: .leading)
        }
      }
      Spacer(minLength: 0)
      if let url = notice.url.flatMap(URL.init(string:)), let action = text?.action {
        Link(destination: url) { Text(action).frame(maxWidth: .infinity) }
          .buttonStyle(.borderedProminent)
          .controlSize(.large)
      }
      if notice.dismissible {
        Button(close, action: onClose).frame(maxWidth: .infinity)
      }
    }
    .padding(24)
  }
}

extension View {
  /// Borderless where it exists (tvOS has it only from 17).
  @ViewBuilder
  fileprivate func closeButtonStyle() -> some View {
    #if os(tvOS)
      buttonStyle(.plain)
    #else
      buttonStyle(.borderless)
    #endif
  }
}
