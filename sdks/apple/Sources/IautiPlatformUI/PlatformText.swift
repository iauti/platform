import SwiftUI

#if SWIFT_PACKAGE
  import IautiPlatform
#endif

/// A message body the way the manifest asks for it (spec §10): `plain` exactly as typed,
/// `markdown` with bold, italic, links and lists. Links open through the environment's `openURL`.
public struct PlatformText: View {
  let source: String
  let format: TextFormat

  public init(_ source: String, format: TextFormat) {
    self.source = source
    self.format = format
  }

  public var body: some View {
    switch format {
    case .plain:
      Text(verbatim: source)
    case .markdown:
      VStack(alignment: .leading, spacing: 8) {
        ForEach(Array(parseText(source).enumerated()), id: \.offset) { _, block in
          BlockView(block: block)
        }
      }
      .accessibilityElement(children: .combine)
    }
  }
}

private struct BlockView: View {
  let block: TextBlock

  var body: some View {
    switch block {
    case .paragraph(let inlines):
      Text(attributed(inlines))
    case .bullets(let items):
      list(items) { _ in "•" }
    case .numbered(let items, let start):
      list(items) { "\(start + $0)." }
    }
  }

  /// Every marker sits in a cell as wide as the longest one ("10." in a list that reaches 10),
  /// trailing-aligned, so the item texts start on one line ("1." and "2." alike).
  private func list(_ items: [[TextInline]], marker: @escaping (Int) -> String) -> some View {
    let widest = items.indices.map(marker).max { $0.count < $1.count } ?? ""
    return VStack(alignment: .leading, spacing: 4) {
      ForEach(Array(items.enumerated()), id: \.offset) { index, item in
        HStack(alignment: .firstTextBaseline, spacing: 6) {
          ZStack(alignment: .trailing) {
            Text(verbatim: widest).monospacedDigit().hidden().accessibilityHidden(true)
            Text(verbatim: marker(index)).monospacedDigit()
          }
          Text(attributed(item))
        }
      }
    }
  }
}

/// Inlines → an `AttributedString` that `Text` renders: bold, italic and tappable links.
public func attributed(_ inlines: [TextInline]) -> AttributedString {
  var out = AttributedString()
  func append(_ nodes: [TextInline], _ intent: InlinePresentationIntent, _ link: URL?) {
    for node in nodes {
      switch node {
      case .text(let s):
        var run = AttributedString(s)
        if !intent.isEmpty { run.inlinePresentationIntent = intent }
        if let link { run.link = link }
        out.append(run)
      case .bold(let c): append(c, intent.union(.stronglyEmphasized), link)
      case .italic(let c): append(c, intent.union(.emphasized), link)
      case .link(let url, let c): append(c, intent, URL(string: url) ?? link)
      }
    }
  }
  append(inlines, [], nil)
  return out
}
