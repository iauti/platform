import IautiPlatform
import Foundation
import Testing

@testable import IautiPlatformUI

@Suite("formatted text")
struct AttributedTextTests {
  @Test func boldItalicAndLinksBecomeAttributes() throws {
    guard case .paragraph(let inlines) = parseText("Hi **bold** ***both*** and [docs](https://x.y)").first else {
      Issue.record("not a paragraph")
      return
    }
    let text = attributed(inlines)
    #expect(String(text.characters) == "Hi bold both and docs")
    let runs = text.runs.map { (String(text[$0.range].characters), $0.inlinePresentationIntent, $0.link) }
    #expect(runs.contains { $0.0 == "bold" && $0.1 == .stronglyEmphasized })
    #expect(runs.contains { $0.0 == "both" && $0.1 == [.stronglyEmphasized, .emphasized] })
    #expect(runs.contains { $0.0 == "docs" && $0.2 == URL(string: "https://x.y") })
    #expect(runs.contains { $0.0 == "Hi " && $0.1 == nil && $0.2 == nil })
  }
}
