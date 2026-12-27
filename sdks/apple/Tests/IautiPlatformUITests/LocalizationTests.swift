import Foundation
import Testing

@testable import IautiPlatform
@testable import IautiPlatformUI

/// The string catalog ships every key the UI asks for, in every language, and app text still wins.
@Suite("localization")
struct LocalizationTests {
  static let sources = URL(fileURLWithPath: #filePath)
    .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
    .appendingPathComponent("Sources/IautiPlatformUI")

  /// key → language → text, read from the catalog's source.
  static func catalog() throws -> [String: [String: String]] {
    let data = try Data(contentsOf: sources.appendingPathComponent("Resources/Localizable.xcstrings"))
    let json = try #require(try JSONSerialization.jsonObject(with: data) as? [String: Any])
    let strings = try #require(json["strings"] as? [String: [String: Any]])
    return strings.mapValues { entry in
      let localizations = entry["localizations"] as? [String: [String: [String: String]]] ?? [:]
      return localizations.compactMapValues { $0["stringUnit"]?["value"] }
    }
  }

  static func bundle(_ language: String) throws -> Bundle {
    let path = try #require(PlatformUIText.bundle.path(forResource: language, ofType: "lproj"), "no \(language).lproj")
    return try #require(Bundle(path: path))
  }

  @Test(arguments: ["en", "de", "ro", "ru"])
  func everyKeyResolves(language: String) throws {
    let catalog = try Self.catalog()
    let bundle = try Self.bundle(language)
    #expect(!catalog.isEmpty)
    for (key, values) in catalog {
      let expected = try #require(values[language], "\(key) has no \(language)")
      #expect(!expected.isEmpty)
      #expect(bundle.localizedString(forKey: key, value: "\u{0}missing", table: "Localizable") == expected, "\(key) in \(language)")
    }
  }

  @Test func germanIsNotEnglish() throws {
    let de = try Self.bundle("de")
    #expect(de.localizedString(forKey: "feedback.form.title", value: nil, table: "Localizable") == "Feedback senden")
    #expect(de.localizedString(forKey: "notices.close", value: nil, table: "Localizable") == "Schließen")
  }

  @Test func everyKeyTheCodeUsesIsInTheCatalog() throws {
    let catalog = try Self.catalog()
    let files = try FileManager.default.contentsOfDirectory(at: Self.sources, includingPropertiesForKeys: nil)
      .filter { $0.pathExtension == "swift" }
    let pattern = try NSRegularExpression(pattern: #"PlatformUIText\.string\("([^"]+)"\)"#)
    var used = Set<String>()
    for file in files {
      let text = try String(contentsOf: file, encoding: .utf8)
      for match in pattern.matches(in: text, range: NSRange(text.startIndex..., in: text)) {
        used.insert(String(text[Range(match.range(at: 1), in: text)!]))
      }
    }
    #expect(used.count > 20)
    #expect(used.subtracting(catalog.keys).isEmpty, "missing from the catalog: \(used.subtracting(catalog.keys))")
    #expect(Set(catalog.keys).subtracting(used).isEmpty, "unused in the catalog: \(Set(catalog.keys).subtracting(used))")
  }

  @Test func defaultsComeFromTheCatalog() {
    let form = FeedbackFormStrings()
    #expect(form.title == PlatformUIText.string("feedback.form.title"))
    #expect(form.title != "feedback.form.title")
    #expect(UpdatePromptStrings().later != "update.later")
  }

  @Test func appTextWins() {
    var form = FeedbackFormStrings()
    form.title = "Tell us"
    form.bug = "Fehler"
    #expect(form.title == "Tell us")
    #expect(form.label(for: .bug) == "Fehler")
    #expect(form.label(for: .idea) == PlatformUIText.string("feedback.form.idea"))
    var prompt = FeedbackPromptStrings()
    prompt.errorTitle = "Oops"
    #expect(prompt.title(for: FeedbackPrompt(trigger: .error, at: Date())) == "Oops")
  }
}
