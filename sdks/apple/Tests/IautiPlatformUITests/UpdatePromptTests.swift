import Foundation
import IautiPlatform
import SwiftUI
import Testing

@testable import IautiPlatformUI

/// What the update prompt shows (spec §6.0).
@Suite("update prompt")
struct UpdatePromptTests {
  let strings = UpdatePromptStrings()

  @Test func noTitleAndNoBodyShowsTheSDKTitleAndBody() {
    let required = UpdateContent(outcome: .required, text: nil, format: .markdown, strings: strings)
    #expect(required.title == strings.requiredTitle)
    #expect(required.body == strings.requiredBody)
    #expect(required.format == .plain)
    #expect(required.later == nil)
    let blocked = UpdateContent(outcome: .block, text: TextEntry(action: "Get it"), format: .plain, strings: strings)
    #expect(blocked.title == strings.blockedTitle)
    #expect(blocked.body == strings.blockedBody)
    #expect(blocked.action == "Get it")
    let recommended = UpdateContent(outcome: .recommended, text: TextEntry(title: "", body: ""), format: .plain, strings: strings)
    #expect(recommended.title == strings.recommendedTitle)
    #expect(recommended.body == strings.recommendedBody)
    #expect(recommended.later == strings.later)
  }

  @Test func aManifestTitleWithoutBodyShowsNoBody() {
    let titled = UpdateContent(outcome: .required, text: TextEntry(title: "Please update"), format: .markdown, strings: strings)
    #expect(titled.title == "Please update")
    #expect(titled.body == nil)
  }

  @Test func aManifestBodyKeepsItsFormat() {
    let content = UpdateContent(
      outcome: .recommended, text: TextEntry(body: "**Faster** sync"), format: .markdown, strings: strings)
    #expect(content.title == strings.recommendedTitle)
    #expect(content.body == "**Faster** sync")
    #expect(content.format == .markdown)
  }

  @Test func theManifestImageWinsOverTheAppImage() {
    let none = UpdateContent(outcome: .recommended, text: nil, format: .plain, strings: strings)
    #expect(!none.hasImage)
    let app = UpdateContent(outcome: .recommended, text: nil, format: .plain, strings: strings, appImage: Image(systemName: "star"))
    #expect(app.hasImage)
    #expect(app.imageURL == nil)
    let manifest = UpdateContent(
      outcome: .recommended, text: nil, format: .plain, strings: strings, imageURL: "https://cdn.example.com/u.png")
    #expect(manifest.imageURL == URL(string: "https://cdn.example.com/u.png"))
  }

  @Test func theBodiesComeFromTheCatalog() {
    #expect(strings.recommendedBody != "update.recommendedBody")
    #expect(strings.requiredBody != "update.requiredBody")
    #expect(strings.blockedBody != "update.blockedBody")
  }
}
